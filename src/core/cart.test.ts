import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { Cart, getCartLineKey } from "./cart.js";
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

        // The second add is a different price, so a second line.
        assert.equal(cart.getTotal(), 300n);
        assert.equal(sumLines(cart), 300n);
        assert.equal(cart.getItems()[0].priceMoney?.amount, 100n);
        assert.equal(cart.getItems()[0].quantity, 1n);
        assert.equal(cart.getItems()[1].priceMoney?.amount, 200n);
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
            priceMoney: { amount: 250n, currency: "CAD" },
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
            priceMoney: { amount: 100n, currency: "CAD" },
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

    it("keeps one line per price and acts on the line it is given", () => {
        const cart = new Cart();
        const at = (amount: bigint, currency: "CAD" | "USD" = "CAD") => ({
            id: "v",
            priceMoney: { amount, currency },
        });
        cart.addQuantity(at(500n));
        cart.addQuantity(at(700n));
        cart.addQuantity(at(500n));
        cart.addQuantity(at(500n, "USD"));

        assert.deepEqual(
            cart.getItems().map((i) => [i.priceMoney?.currency, i.quantity]),
            [
                ["CAD", 2n],
                ["CAD", 1n],
                ["USD", 1n],
            ],
        );
        assert.equal(cart.getTotal(), 2200n);

        cart.removeQuantity(at(500n));
        assert.deepEqual(
            cart.getItems().map((i) => i.quantity),
            [1n, 1n, 1n],
        );
        cart.removeItem(at(700n));
        assert.deepEqual(
            cart.getItems().map((i) => i.priceMoney?.amount),
            [500n, 500n],
        );
        cart.removeQuantity(at(500n, "USD"));
        assert.equal(cart.getItems().length, 1);
        assert.equal(cart.getTotal(), 500n);
    });

    it("lets a bare item act on the first line with its key", () => {
        const cart = new Cart();
        cart.addQuantity({
            id: "v",
            priceMoney: { amount: 500n, currency: "CAD" },
        });
        cart.addQuantity({
            id: "v",
            priceMoney: { amount: 700n, currency: "CAD" },
        });

        cart.setItemPrice({ id: "v" }, { amount: 900n, currency: "CAD" });
        assert.deepEqual(
            cart.getItems().map((i) => i.priceMoney?.amount),
            [900n, 700n],
        );
        cart.removeQuantity({ id: "v" });
        assert.deepEqual(
            cart.getItems().map((i) => i.priceMoney?.amount),
            [700n],
        );
        cart.removeItem({ id: "v" });
        assert.equal(cart.getItems().length, 0);
    });

    it("lets a bare addQuantity raise an existing line, and start one only when none exists", () => {
        const cart = new Cart();
        cart.addQuantity({
            id: "v",
            priceMoney: { amount: 500n, currency: "CAD" },
        });
        cart.addQuantity({
            id: "v",
            priceMoney: { amount: 700n, currency: "CAD" },
        });

        cart.addQuantity({ id: "v" });
        assert.deepEqual(
            cart.getItems().map((i) => [i.priceMoney?.amount, i.quantity]),
            [
                [500n, 2n],
                [700n, 1n],
            ],
        );
        assert.equal(cart.getTotal(), 1700n);

        cart.addQuantity({ id: "other" });
        assert.equal(cart.getItems().length, 3);
        cart.addQuantity({ id: "other" });
        assert.equal(cart.getItems().length, 3);
        assert.equal(cart.getItems()[2].quantity, 2n);
    });

    it("merges lines when setItemPrice lands on another line's price", () => {
        const cart = new Cart();
        const at = (amount: bigint) => ({
            id: "v",
            priceMoney: { amount, currency: "CAD" as const },
        });
        cart.addQuantity(at(500n));
        cart.addQuantity(at(500n));
        cart.addQuantity(at(700n));

        cart.setItemPrice(at(700n), { amount: 500n, currency: "CAD" });
        const items = cart.getItems();
        assert.equal(items.length, 1);
        assert.equal(items[0].quantity, 3n);
        assert.equal(cart.getTotal(), 1500n);

        // Setting a line to its own price changes nothing.
        cart.setItemPrice(at(500n), { amount: 500n, currency: "CAD" });
        assert.equal(cart.getItems()[0].quantity, 3n);
        // An unknown line is left alone.
        cart.setItemPrice(at(123n), { amount: 1n, currency: "CAD" });
        assert.equal(cart.getTotal(), 1500n);
    });

    it("gives every line a distinct, stable key", () => {
        const a = {
            id: "v",
            priceMoney: { amount: 500n, currency: "CAD" as const },
        };
        assert.equal(getCartLineKey(a), getCartLineKey({ ...a, quantity: 4n }));
        const keys = [
            getCartLineKey(a),
            getCartLineKey({
                ...a,
                priceMoney: { amount: 501n, currency: "CAD" },
            }),
            getCartLineKey({
                ...a,
                priceMoney: { amount: 500n, currency: "USD" },
            }),
            getCartLineKey({ id: "v" }),
            getCartLineKey({ id: 'v","CAD","500' }),
        ];
        assert.equal(new Set(keys).size, keys.length);
        assert.throws(() => getCartLineKey({}), /id|itemId/i);

        const cart = new Cart();
        cart.addQuantity(a);
        cart.addQuantity({
            ...a,
            priceMoney: { amount: 700n, currency: "CAD" },
        });
        const lineKeys = cart.getItems().map(getCartLineKey);
        assert.equal(new Set(lineKeys).size, 2);
        assert.deepEqual(cart.clone().getItems().map(getCartLineKey), lineKeys);
    });

    it("matches an independent integer ledger across a seeded random operation sequence", () => {
        const rng = makeRng(20261224);
        const cart = new Cart();
        // Insertion-ordered lines keyed by item and price.
        type Line = { id: string; price: bigint | null; qty: bigint };
        const ledger = new Map<string, Line>();
        const ids = ["a", "b", "c"];
        const prices = [100n, 250n, 999n];
        const lk = (id: string, price: bigint | null) => `${id}/${price}`;

        const expectedTotal = () => {
            let total = 0n;
            for (const entry of ledger.values()) {
                total += entry.qty * (entry.price ?? 0n);
            }
            return total;
        };
        const firstWithId = (id: string) =>
            [...ledger.values()].find((e) => e.id === id);

        for (let step = 0; step < 600; step++) {
            const id = ids[Math.floor(rng() * ids.length)];
            const price = prices[Math.floor(rng() * prices.length)];
            const newPrice = prices[Math.floor(rng() * prices.length)];
            const op = Math.floor(rng() * 6);
            // Half the adds, removals and reprices pass a bare item (no price).
            const bare = rng() < 0.5;
            const ref: CartItem = bare
                ? { id }
                : { id, priceMoney: { amount: price, currency: "CAD" } };
            const target = bare ? firstWithId(id) : ledger.get(lk(id, price));

            if (op === 1 && bare) {
                // A bare add raises the first line with the key, or starts an
                // unpriced line when there is none.
                cart.addQuantity(ref);
                if (target) {
                    target.qty += 1n;
                } else {
                    ledger.set(lk(id, null), { id, price: null, qty: 1n });
                }
            } else if (op === 0 || op === 1) {
                const input: CartItem = {
                    id,
                    priceMoney: { amount: price, currency: "CAD" },
                };
                cart.addQuantity(input);
                // Mutate input right after add to catch any aliasing leak
                input.priceMoney!.amount = price + 777n;

                const cur = ledger.get(lk(id, price));
                if (!cur) {
                    ledger.set(lk(id, price), { id, price, qty: 1n });
                } else {
                    cur.qty += 1n;
                }
            } else if (op === 2) {
                cart.removeQuantity(ref);
                if (target) {
                    if (target.qty <= 1n) {
                        ledger.delete(lk(target.id, target.price));
                    } else {
                        target.qty -= 1n;
                    }
                }
            } else if (op === 3) {
                const money = { amount: newPrice, currency: "CAD" as const };
                cart.setItemPrice(ref, money);
                money.amount = newPrice + 333n;
                if (target && target.price !== newPrice) {
                    // The repriced line keeps its position; a line already at
                    // the new price is folded into it.
                    const dest = ledger.get(lk(id, newPrice));
                    const oldKey = lk(target.id, target.price);
                    const rebuilt: [string, Line][] = [];
                    for (const [k, e] of ledger.entries()) {
                        if (k === oldKey) {
                            rebuilt.push([
                                lk(id, newPrice),
                                {
                                    ...e,
                                    price: newPrice,
                                    qty: e.qty + (dest?.qty ?? 0n),
                                },
                            ]);
                        } else if (e !== dest) {
                            rebuilt.push([k, e]);
                        }
                    }
                    ledger.clear();
                    for (const [k, e] of rebuilt) ledger.set(k, e);
                }
            } else if (op === 4 && rng() < 0.3) {
                cart.clearCart();
                ledger.clear();
            } else if (op === 5) {
                cart.removeItem(ref);
                if (target) ledger.delete(lk(target.id, target.price));
            }

            assert.equal(cart.getTotal(), expectedTotal(), `step ${step}`);
            assert.equal(sumLines(cart), expectedTotal(), `step ${step} sum`);
            const lines = cart.getItems();
            assert.equal(lines.length, ledger.size, `step ${step} line count`);
            assert.equal(
                new Set(lines.map(getCartLineKey)).size,
                lines.length,
                `step ${step} line keys are unique`,
            );
            const expected = [...ledger.values()];
            lines.forEach((line, i) => {
                assert.equal(line.id, expected[i].id, `step ${step} order`);
                assert.equal(line.quantity, expected[i].qty, `step ${step}`);
                assert.equal(
                    line.priceMoney?.amount ?? null,
                    expected[i].price,
                    `step ${step} price`,
                );
            });
        }
    });
});
