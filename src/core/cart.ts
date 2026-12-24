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

export class Cart {
    protected items: CartItem[];

    constructor() {
        this.items = [];
    }

    private getItemKey(item: CartItem): string {
        const key = item.id || item.itemId || "";
        if (typeof key !== "string" || key.length === 0) {
            throw new Error("CartItem must have a non-empty id or itemId");
        }
        return key;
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
                item.quantity !== undefined && item.priceMoney !== undefined
                    ? sum +
                      BigInt(item.priceMoney.amount) * BigInt(item.quantity)
                    : sum,
            0n,
        );
    }

    public addQuantity(item: CartItem) {
        const key = this.getItemKey(item);
        const existingItem = this.items.find(
            (cartItem) => this.getItemKey(cartItem) === key,
        );

        if (!existingItem) {
            this.items.push({ ...cloneValue(item), quantity: 1n });
        } else {
            this.items = this.items.map((cartItem) =>
                this.getItemKey(cartItem) === key
                    ? { ...cartItem, quantity: (cartItem.quantity ?? 0n) + 1n }
                    : cartItem,
            );
        }
    }

    public removeQuantity(item: CartItem) {
        const key = this.getItemKey(item);
        const existingItem = this.items.find(
            (cartItem) => this.getItemKey(cartItem) === key,
        );

        if (existingItem) {
            if ((existingItem.quantity ?? 0n) <= 1n) {
                this.removeItem(item);
            } else {
                this.items = this.items.map((cartItem) =>
                    this.getItemKey(cartItem) === key
                        ? {
                              ...cartItem,
                              quantity: (cartItem.quantity ?? 0n) - 1n,
                          }
                        : cartItem,
                );
            }
        }
    }

    public setItemPrice(item: CartItem, priceMoney: Money) {
        const key = this.getItemKey(item);
        const ownedPrice = cloneValue(priceMoney);
        this.items = this.items.map((cartItem) =>
            this.getItemKey(cartItem) === key
                ? { ...cartItem, priceMoney: ownedPrice }
                : cartItem,
        );
    }

    public removeItem(item: CartItem) {
        const key = this.getItemKey(item);
        this.items = this.items.filter(
            (cartItem) => this.getItemKey(cartItem) !== key,
        );
    }
}
