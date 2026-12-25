// Generic POS types
export type {
    Money,
    ItemSummary,
    SalesChannel,
    ItemVariation,
    ItemVariationLocationOverrides,
    ItemCategory,
    Item,
    ItemCatalog,
    MoneyInput,
    ItemVariationLocationOverrideInput,
    ItemVariationInput,
    ItemInput,
    ItemCategoryInput,
    ItemQuery,
    ItemPage,
    CatalogFieldError,
    CatalogImportRowResult,
    CatalogImportReport,
    CatalogCsvColumn,
    CartItem,
    TenderType,
    CardBrand,
    CardEntryMethod,
    PaymentStatus,
    OrderState,
    DiscountType,
    Discount,
    Tender,
    Order,
    OrderListFilters,
    PhysicalOrderPage,
    CheckoutMethod,
    CheckoutDetails,
    DeviceType,
    IConfigDevice,
    ProviderId,
    Address,
    Location,
    LocationHours,
    TimePeriod,
    Time,
    ScopeResource,
    ScopeAction,
    CoreScope,
    PluginScope,
    Scope,
    Role,
    PrincipalKind,
    Principal,
    ApiError,
    Customer,
    CustomerInput,
    CustomerQuery,
    CustomerPage,
    Member,
    MemberPage,
    MemberPatch,
    MemberQuery,
    MemberSignupPolicy,
    MemberStatus,
    ApiCredential,
    ApiCredentialInput,
    ApiCredentialSecret,
    PaymentProcessorCapabilities,
    PaymentProcessorInfo,
    CheckoutStatus,
    InvoiceStatus,
    OnlinePaymentKind,
    OnlinePaymentStatus,
    OrderPaymentStatus,
    OnlinePayment,
    ProcessorEvent,
} from "./types/index.js";

// Reference data (generated, see data/README.md)
export {
    COUNTRIES,
    POSTAL_CODE_LABELS,
    SUBDIVISION_LABELS,
    LOCALITY_LABELS,
    DEPENDENT_LOCALITY_LABELS,
} from "./types/countries.js";
export type {
    Country,
    CountryCode,
    AddressField,
    SubdivisionCodeOf,
    PostalCodeType,
    SubdivisionType,
    LocalityType,
    DependentLocalityType,
} from "./types/countries.js";
export { CURRENCIES, CURRENCY_COUNTRIES } from "./types/currencies.js";
export type { CurrencyCode } from "./types/currencies.js";

export {
    CATALOG_CSV_COLUMNS,
    SALES_CHANNELS,
    PHYSICAL_TENDER_TYPES,
    isPhysicalTender,
} from "./types/index.js";
export { CORE_SCOPES } from "./types/principal.js";

// Core
export { Cart, getCartLineKey } from "./core/cart.js";

// Utilities
export {
    bigintReplacer,
    stripBigints,
    parseMoney,
    type Serialized,
} from "./util/bigintReplacer.js";
export { validateAddress, type AddressError } from "./util/address.js";
export {
    toBigIntAmount,
    convertCentsToDollars,
    convertDollarsToCents,
} from "./util/money.js";
