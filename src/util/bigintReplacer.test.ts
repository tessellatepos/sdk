import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { parseMoney, stripBigints } from "./bigintReplacer.js";
import type { Money } from "../types/money.js";
import type { Item } from "../types/catalog.js";

describe("stripBigints and parseMoney", () => {
    it("serializes zero, null, undefined, nested overrides, dates, and values past MAX_SAFE_INTEGER", () => {
        const big = BigInt(Number.MAX_SAFE_INTEGER) + 123456n;
        const createdAt = new Date("2026-12-24T12:00:00.000Z");

        assert.equal(stripBigints(undefined), null);
        assert.equal(stripBigints(null), null);
        assert.equal(stripBigints(0n), "0");
        assert.equal(stripBigints(big), "9007199254864447");

        const item: Item = {
            id: "item-1",
            name: "Coffee",
            variations: [
                {
                    id: "var-1",
                    priceMoney: { amount: 0n, currency: "CAD" },
                    locationOverrides: [
                        {
                            locationId: "loc-1",
                            priceMoney: { amount: big, currency: "USD" },
                        },
                    ],
                },
            ],
        };

        const serializedItem = stripBigints(item);
        assert.ok(serializedItem !== null);
        assert.equal(serializedItem.variations?.[0].priceMoney?.amount, "0");
        assert.equal(
            serializedItem.variations?.[0].locationOverrides?.[0].priceMoney
                ?.amount,
            "9007199254864447",
        );

        const withDate = stripBigints({
            amount: 100n,
            createdAt,
            empty: null,
        });
        assert.deepEqual(withDate, {
            amount: "100",
            createdAt: "2026-12-24T12:00:00.000Z",
            empty: null,
        });

        const parsed = parseMoney(
            serializedItem.variations?.[0].locationOverrides?.[0].priceMoney,
        );
        assert.deepEqual(parsed, { amount: big, currency: "USD" });
    });

    it("rejects bigint arithmetic on serialized values at compile time and allows it after parseMoney", () => {
        const money: Money = { amount: 100n, currency: "CAD" };
        const dto = stripBigints(money);
        assert.ok(dto !== null);

        // Compile-time guards (not executed): dto.amount is string, not bigint
        const _typeChecks = () => {
            // @ts-expect-error serialized amount is string, not bigint
            const _asBigint: bigint = dto.amount;
            void _asBigint;
            // @ts-expect-error cannot subtract bigint from string
            const _sub = dto.amount - 1n;
            void _sub;
            // @ts-expect-error cannot multiply string by bigint
            const _mul = dto.amount * 2n;
            void _mul;
        };
        void _typeChecks;

        const checkString: string = dto.amount;
        assert.equal(checkString, "100");

        const decoded = parseMoney(dto);
        assert.ok(decoded !== undefined);
        const incremented: bigint = decoded.amount + 1n;
        assert.equal(incremented, 101n);
    });

    it("parseMoney returns undefined for invalid shapes", () => {
        assert.equal(parseMoney(null), undefined);
        assert.equal(parseMoney("100"), undefined);
        assert.equal(parseMoney({ amount: "100" }), undefined);
        assert.equal(parseMoney({ currency: "CAD" }), undefined);
        assert.equal(
            parseMoney({ amount: "not-a-number", currency: "CAD" }),
            undefined,
        );
    });
});
