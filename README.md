# @tessellatepos/sdk

Types and helpers shared by every part of Tessellate, an open source
point-of-sale platform: items, orders, tenders, customers, a cart, exact money
handling, and address and currency data for each country.

The cart, order and money code works with any payment provider, and the package
has no runtime dependencies. The Tessellate backend, web till, mobile app and plugins all use
it.

Writing a plugin? Start with
[`@tessellatepos/plugin-sdk`](https://github.com/tessellatepos/plugin-sdk),
which builds on this package.

## Install

```sh
npm install @tessellatepos/sdk
```

The package is ESM only and ships its own TypeScript types. It is in alpha, so
any release can change the API; pin an exact version.

## Example

```ts
import {
    Cart,
    convertCentsToDollars,
    convertDollarsToCents,
    type CartItem,
} from "@tessellatepos/sdk";

const cart = new Cart();
const coffee: CartItem = {
    id: "coffee-large",
    name: "Large coffee",
    priceMoney: { amount: 425n, currency: "CAD" },
};

cart.addQuantity(coffee);
cart.addQuantity(coffee); // one line, quantity 2n

const total = cart.getTotal(); // 850n
convertCentsToDollars(total); // "8.50"

const tendered = convertDollarsToCents("10.00"); // 1000n, or null if invalid
if (tendered !== null) {
    convertCentsToDollars(tendered - total); // "1.50"
}
```

## Money

`Money` is `{ amount, currency }`. `amount` is a `bigint` in the currency's
minor unit, so 425n CAD is $4.25.

`JSON.stringify` throws on a `bigint`. Use these helpers when an amount crosses
the network:

| Helper                         | What it does                                                                                                    |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `bigintReplacer`               | `JSON.stringify` replacer that writes each `bigint` as a string                                                 |
| `stripBigints(value)`          | Copies a value with each `bigint` as a string                                                                   |
| `parseMoney(money)`            | Turns received money back into `Money`, or `undefined` if a field is missing or the amount isn't a whole number |
| `Serialized<T>`                | The type of `T` after it has been sent as JSON                                                                  |
| `toBigIntAmount(value)`        | Converts a `bigint`, number or string amount to `bigint`                                                        |
| `convertCentsToDollars(cents)` | `1050n` to `"10.50"`                                                                                            |
| `convertDollarsToCents(text)`  | `"10.5"` to `1050n` without floating point, or `null` if it isn't an amount                                     |

The two dollar helpers assume two decimal places, so they are wrong for a
currency such as JPY.

## Cart

`Cart` keeps one line per item and unit price. The same item added at $5.00 and
at $7.00 is two lines; added twice at $5.00 it is one line with quantity 2.
`getCartLineKey(item)` returns a stable key for a line, which suits a UI list.

| Method                          | What it does                                                         |
| ------------------------------- | -------------------------------------------------------------------- |
| `addQuantity`, `removeQuantity` | Raise or lower a line's quantity by one, adding or removing the line |
| `removeItem`                    | Remove a line                                                        |
| `setItemPrice`                  | Change a line's price, merging it with a line already at that price  |
| `getItems`, `getTotal`          | Read a copy of the lines, or the total as a `bigint`                 |
| `clearCart`, `clone`            | Empty the cart, or copy it                                           |

## What else is in it

- **Types** for catalog items, orders, tenders, discounts, customers, members,
  locations, devices, and the principals and scopes used for access control.
- **Countries and currencies**: `COUNTRIES` has each country's address format,
  required fields, subdivisions and currency. `CURRENCIES` maps a currency code
  to its name. [data/README.md](https://github.com/tessellatepos/sdk/blob/main/data/README.md)
  lists the sources.
- **Addresses**: `validateAddress(address)` checks an address against its
  country's rules and returns the errors.
- **Tenders**: `PHYSICAL_TENDER_TYPES` and `isPhysicalTender`.
- **Catalog CSV**: `CATALOG_CSV_COLUMNS`, the columns of the catalog import file.

[src/index.ts](https://github.com/tessellatepos/sdk/blob/main/src/index.ts)
is the full list of exports.

## Develop

```sh
pnpm install
pnpm build     # compiles src/ to lib/
pnpm test
pnpm lint
```

`src/types/countries.ts` and `src/types/currencies.ts` are generated. To change
them, follow the data README linked above.

Each merge to `main` publishes a nightly build to GitHub Packages under the
`nightly` tag. Installing it needs a GitHub token with `read:packages`.

## License

[Apache-2.0](https://github.com/tessellatepos/sdk/blob/main/LICENSE.md)
