import type { CartItem } from "../types/cart.js";
import type { Money } from "../types/money.js";

function cloneValue<T>(value: T): T {
    if (value === null || typeof value !== "object") {
        return value;
    }
    if (value instanceof Date) {
        return new Date(value.getTime()) as unknown as T;
    }
    if (Array.isArray(value)) {
        return value.map((entry) => cloneValue(entry)) as unknown as T;
    }
    const copy: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
        copy[k] = cloneValue(v);
    }
    return copy as T;
}

function itemKey(item: CartItem): string {
    const key = item.id || item.itemId || "";
    if (typeof key !== "string" || key.length === 0) {
        throw new Error("CartItem must have a non-empty id or itemId");
    }
    return key;
}

/** True when both prices have the same amount and currency. */
function samePrice(a: Money, b: Money): boolean {
    return a.currency === b.currency && BigInt(a.amount) === BigInt(b.amount);
}

/**
 * A stable, unique key for the cart line an item sits on: the item key plus
 * its unit price (amount and currency). Two lines in one cart never share a
 * key, so a UI can use it as a list key and to find a line again after the
 * cart is cloned. An item with no price gets a key of its own, distinct from
 * every priced line of the same item.
 */
export function getCartLineKey(item: CartItem): string {
    const key = itemKey(item);
    const price = item.priceMoney;
    return price == null
        ? JSON.stringify([key])
        : JSON.stringify([
              key,
              price.currency,
              BigInt(price.amount).toString(),
          ]);
}

/**
 * Items being bought, one line per item and unit price.
 *
 * A line is identified by the item key (`id`, else `itemId`) together with the
 * unit price, so the same variable-price item added at 5.00 and at 7.00 is two
 * lines, and added twice at 5.00 is one line with quantity 2.
 *
 * `addQuantity`, `removeQuantity`, `removeItem` and `setItemPrice` act on the
 * line matching the item passed in, price included. An item with no price
 * matches the first line with that key, so a bare `addQuantity({ id })` raises
 * the quantity of a line already in the cart and adds an unpriced line only
 * when the cart has none with that key. `setItemPrice` to a price another line
 * of the same item already has merges the two lines and adds their quantities.
 */
export class Cart {
    protected items: CartItem[];

    constructor() {
        this.items = [];
    }

    /** Index of the line `item` refers to, or -1 when there is none. */
    private findLine(item: CartItem): number {
        const key = itemKey(item);
        const price = item.priceMoney;
        return this.items.findIndex(
            (line) =>
                itemKey(line) === key &&
                (price == null ||
                    (line.priceMoney != null &&
                        samePrice(line.priceMoney, price))),
        );
    }

    public clone(): Cart {
        const copy = new Cart();
        copy.items = this.items.map((item) => cloneValue(item));
        return copy;
    }

    public clearCart() {
        this.items = [];
    }

    public getItems(): CartItem[] {
        return this.items.map((item) => cloneValue(item));
    }

    public getTotal(): bigint {
        return this.items.reduce(
            (sum, item) =>
                item.quantity != null && item.priceMoney != null
                    ? sum +
                      BigInt(item.priceMoney.amount) * BigInt(item.quantity)
                    : sum,
            0n,
        );
    }

    public addQuantity(item: CartItem) {
        const index = this.findLine(item);

        if (index === -1) {
            this.items = [...this.items, { ...cloneValue(item), quantity: 1n }];
        } else {
            this.items = this.items.map((line, i) =>
                i === index
                    ? { ...line, quantity: (line.quantity ?? 0n) + 1n }
                    : line,
            );
        }
    }

    public removeQuantity(item: CartItem) {
        const index = this.findLine(item);
        if (index === -1) {
            return;
        }
        if ((this.items[index].quantity ?? 0n) <= 1n) {
            this.items = this.items.filter((_, i) => i !== index);
        } else {
            this.items = this.items.map((line, i) =>
                i === index
                    ? { ...line, quantity: (line.quantity ?? 0n) - 1n }
                    : line,
            );
        }
    }

    public setItemPrice(item: CartItem, priceMoney: Money) {
        const index = this.findLine(item);
        if (index === -1) {
            return;
        }
        const ownedPrice = cloneValue(priceMoney);
        const key = itemKey(this.items[index]);
        const other = this.items.findIndex(
            (line, i) =>
                i !== index &&
                itemKey(line) === key &&
                line.priceMoney != null &&
                samePrice(line.priceMoney, ownedPrice),
        );
        const quantity =
            (this.items[index].quantity ?? 0n) +
            (other === -1 ? 0n : (this.items[other].quantity ?? 0n));
        this.items = this.items
            .map((line, i) =>
                i === index
                    ? {
                          ...line,
                          priceMoney: ownedPrice,
                          ...(other === -1 ? {} : { quantity }),
                      }
                    : line,
            )
            .filter((_, i) => i !== other);
    }

    public removeItem(item: CartItem) {
        const index = this.findLine(item);
        if (index !== -1) {
            this.items = this.items.filter((_, i) => i !== index);
        }
    }
}
