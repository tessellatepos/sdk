import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Cart } from "./cart.js";
import type { CartItem } from "../types/cart.js";

function sumLines(cart: Cart): bigint {
    return cart
        .getItems()
        .reduce(
            (sum, item) =>
                item.priceMoney && item.quantity !== undefined
                    ? sum +
                      BigInt(item.priceMoney.amount) * BigInt(item.quantity)
                    : sum,
            0n,
        );
}

function makeRng(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
        state = (1664525 * state + 1013904223) >>> 0;
        return state / 0x100000000;
    };
}

describe("Cart line integrity", () => {
    it("matches review cart.mjs: caller priceMoney mutation does not skew total or stored price", () => {
        const cart = new Cart();
        const a: CartItem = {
            id: "a",
            priceMoney: { amount: 100n, currency: "CAD" },
        };
        cart.addQuantity(a);
        a.priceMoney!.amount = 200n;
        cart.addQuantity(a);

        assert.equal(cart.getTotal(), 200n);
        assert.equal(sumLines(cart), 200n);
        assert.equal(cart.getItems()[0].priceMoney?.amount, 100n);
        assert.equal(cart.getItems()[0].quantity, 2n);
    });

    it("rejects items with neither id nor itemId before mutating the cart", () => {
        const cart = new Cart();
        cart.addQuantity({
            id: "existing",
            priceMoney: { amount: 500n, currency: "CAD" },
        });

        const noIdCases: CartItem[] = [
            { name: "100", priceMoney: { amount: 100n, currency: "CAD" } },
            { id: "", priceMoney: { amount: 100n, currency: "CAD" } },
            { itemId: "", priceMoney: { amount: 100n, currency: "CAD" } },
            {
                id: null,
                itemId: null,
                priceMoney: { amount: 300n, currency: "CAD" },
            },
        ];

        for (const bad of noIdCases) {
            assert.throws(() => cart.addQuantity(bad), /id|itemId/i);
            assert.throws(() => cart.removeQuantity(bad), /id|itemId/i);
            assert.throws(
                () =>
                    cart.setItemPrice(bad, {
                        amount: 999n,
                        currency: "CAD",
                    }),
                /id|itemId/i,
            );
            assert.throws(() => cart.removeItem(bad), /id|itemId/i);
        }

        assert.equal(cart.getItems().length, 1);
        assert.equal(cart.getItems()[0].id, "existing");
        assert.equal(cart.getTotal(), 500n);
    });

    it("treats a null priceMoney like a missing price in getTotal()", () => {
        const cart = new Cart();
        cart.addQuantity({
            id: "null-price",
            priceMoney: null as unknown as undefined,
        });
        assert.equal(cart.getTotal(), 0n);

        cart.addQuantity({
            id: "priced",
            priceMoney: { amount: 250n, currency: "CAD" },
        });
        assert.equal(cart.getTotal(), 250n);
        assert.equal(cart.getItems().length, 2);
    });

    it("falls back to itemId when id is empty string", () => {
        const cart = new Cart();
        cart.addQuantity({
            id: "",
            itemId: "var-1",
            priceMoney: { amount: 250n, currency: "CAD" },
        });
        cart.addQuantity({
            itemId: "var-1",
            priceMoney: { amount: 999n, currency: "CAD" },
        });
        assert.equal(cart.getItems().length, 1);
        assert.equal(cart.getItems()[0].quantity, 2n);
        assert.equal(cart.getItems()[0].priceMoney?.amount, 250n);
        assert.equal(cart.getTotal(), 500n);
    });

    it("deep-copies nested objects and arrays on ingress and egress", () => {
        const cart = new Cart();
        const item: CartItem = {
            id: "nested",
            priceMoney: { amount: 100n, currency: "CAD" },
            parent: { id: "p1", name: "Coffee" },
            channels: ["pos"],
            locationOverrides: [
                {
                    locationId: "loc-1",
                    priceMoney: { amount: 150n, currency: "CAD" },
                },
            ],
        };
        cart.addQuantity(item);

        // Mutate caller's nested values
        item.priceMoney!.amount = 999n;
        item.parent!.name = "Mutated Parent";
        item.channels!.push("online");
        item.locationOverrides![0].priceMoney!.amount = 888n;
        item.locationOverrides!.push({ locationId: "loc-2" });

        const snapshot = cart.getItems();
        assert.equal(snapshot[0].priceMoney?.amount, 100n);
        assert.equal(snapshot[0].parent?.name, "Coffee");
        assert.deepEqual(snapshot[0].channels, ["pos"]);
        assert.equal(snapshot[0].locationOverrides?.length, 1);
        assert.equal(
            snapshot[0].locationOverrides?.[0].priceMoney?.amount,
            150n,
        );

        // Mutate values returned by getItems()
        snapshot[0].priceMoney!.amount = 777n;
        snapshot[0].parent!.name = "Snapshot Parent";
        snapshot[0].channels!.push("online");
        snapshot[0].locationOverrides![0].priceMoney!.amount = 666n;
        snapshot[0].locationOverrides!.pop();

        const after = cart.getItems();
        assert.equal(after[0].priceMoney?.amount, 100n);
        assert.equal(after[0].parent?.name, "Coffee");
        assert.deepEqual(after[0].channels, ["pos"]);
        assert.equal(after[0].locationOverrides?.length, 1);
        assert.equal(after[0].locationOverrides?.[0].priceMoney?.amount, 150n);
        assert.equal(cart.getTotal(), 100n);
    });

    it("updates stored price only via setItemPrice and deep-copies the new price", () => {
        const cart = new Cart();
        cart.addQuantity({
            id: "a",
            priceMoney: { amount: 100n, currency: "CAD" },
        });
        cart.addQuantity({
            id: "a",
            priceMoney: { amount: 250n, currency: "CAD" },
        });
        assert.equal(cart.getTotal(), 200n);

        const override = { amount: 300n, currency: "CAD" as const };
        cart.setItemPrice({ id: "a" }, override);
        override.amount = 999n;

        assert.equal(cart.getItems()[0].priceMoney?.amount, 300n);
        assert.equal(cart.getTotal(), 600n);
    });

    it("clone() returns an independent cart preserving lines, quantities, and prices", () => {
        const original = new Cart();
        original.addQuantity({
            id: "a",
            priceMoney: { amount: 100n, currency: "CAD" },
            parent: { id: "p1", name: "Item A" },
            channels: ["pos"],
        });
        original.addQuantity({
            id: "a",
            priceMoney: { amount: 100n, currency: "CAD" },
        });

        const cloned = original.clone();
        assert.equal(cloned.getTotal(), 200n);
        assert.deepEqual(cloned.getItems(), original.getItems());

        // Mutate clone
        cloned.setItemPrice({ id: "a" }, { amount: 250n, currency: "CAD" });
        cloned.addQuantity({
            id: "b",
            priceMoney: { amount: 50n, currency: "CAD" },
        });

        assert.equal(original.getTotal(), 200n);
        assert.equal(original.getItems().length, 1);
        assert.equal(original.getItems()[0].priceMoney?.amount, 100n);

        assert.equal(cloned.getTotal(), 550n);
        assert.equal(cloned.getItems().length, 2);

        // Mutate original
        original.clearCart();
        assert.equal(original.getTotal(), 0n);
        assert.equal(original.getItems().length, 0);
        assert.equal(cloned.getTotal(), 550n);
        assert.equal(cloned.getItems().length, 2);
    });

    it("remains compatible with Object.assign(Object.create(Cart.prototype), cart)", () => {
        const cart = new Cart();
        cart.addQuantity({
            id: "a",
            priceMoney: { amount: 150n, currency: "CAD" },
        });
        const shallowCopy: Cart = Object.assign(
            Object.create(Cart.prototype),
            cart,
        );
        assert.equal(shallowCopy.getTotal(), 150n);
        assert.equal(shallowCopy.getItems().length, 1);
    });

    it("matches an independent integer ledger across a seeded random operation sequence", () => {
        const rng = makeRng(20261224);
        const cart = new Cart();
        const ledger = new Map<string, { qty: bigint; price: bigint }>();
        const ids = ["a", "b", "c", "d", "e"];

        const expectedTotal = () => {
            let total = 0n;
            for (const entry of ledger.values()) {
                total += entry.qty * entry.price;
            }
            return total;
        };

        for (let step = 0; step < 300; step++) {
            const id = ids[Math.floor(rng() * ids.length)];
            const price = BigInt(Math.floor(rng() * 5000));
            const op = Math.floor(rng() * 5);

            if (op === 0 || op === 1) {
                const input: CartItem = {
                    id,
                    priceMoney: { amount: price, currency: "CAD" },
                };
                cart.addQuantity(input);
                // Mutate input right after add to catch any aliasing leak
                input.priceMoney!.amount = price + 777n;

                const cur = ledger.get(id);
                if (!cur) {
                    ledger.set(id, { qty: 1n, price });
                } else {
                    cur.qty += 1n;
                }
            } else if (op === 2) {
                cart.removeQuantity({ id });
                const cur = ledger.get(id);
                if (cur) {
                    if (cur.qty <= 1n) {
                        ledger.delete(id);
                    } else {
                        cur.qty -= 1n;
                    }
                }
            } else if (op === 3) {
                const newPrice = { amount: price, currency: "CAD" as const };
                cart.setItemPrice({ id }, newPrice);
                newPrice.amount = price + 333n;
                const cur = ledger.get(id);
                if (cur) {
                    cur.price = price;
                }
            } else if (op === 4 && rng() < 0.15) {
                cart.clearCart();
                ledger.clear();
            } else {
                cart.removeItem({ id });
                ledger.delete(id);
            }

            assert.equal(cart.getTotal(), expectedTotal(), `step ${step}`);
            assert.equal(sumLines(cart), expectedTotal(), `step ${step} sum`);
            assert.equal(
                cart.getItems().length,
                ledger.size,
                `step ${step} line count`,
            );
            for (const item of cart.getItems()) {
                const entry = ledger.get(item.id!);
                assert.ok(entry, `step ${step} unexpected item ${item.id}`);
                assert.equal(item.quantity, entry.qty);
                assert.equal(item.priceMoney?.amount, entry.price);
            }
        }
    });
});
