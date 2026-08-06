"use strict";

const fs = require("fs");
const path = require("path");


// Reference catalog

const PROTOCOL_VERSION = 1;
const CATEGORY_ID = "example-catalog";
const MANIFEST_PATH = path.resolve(__dirname, "..", "ASLM_Module.json");

const FILTERS = [
    { key: "with-tags", title: "With tags", kind: "capability", sortOrder: 1 },
    { key: "with-variants", title: "With variants", kind: "capability", sortOrder: 2 },
];

// ASLM resolves these names within the response that contains the details or tags.
const FIELD_RESOURCES = {
    colors: { accent: "#36558F" },
    icons: { module: { path: "icon.png" } },
};

// Build a compact list row and keep individual variants and information blocks in the detail response.
function catalogEntry(number, { variants = [], defaultVariantIndex = 0, blocks = [], ...metadata } = {}) {
    const key = `aslm-nodejs-example:${number}`;
    const detail = { resourceKey: key, title: `Example ${number}`, ...metadata };
    const item = { ...detail, sortOrder: number };

    // The list advertises the count and default key. Only describe_item sends the individual choices.
    if (variants.length) {
        detail.variants = variants.map((variant, index) => ({
            ...variant,
            resourceKey: `${key}:variant-${index + 1}`,
            sortOrder: index + 1,
        }));
        detail.defaultVariantResourceKey = detail.variants[defaultVariantIndex].resourceKey;
        item.variantCount = detail.variants.length;
        item.defaultVariantResourceKey = detail.defaultVariantResourceKey;
    }

    if (blocks.length) detail.blocks = blocks;
    return { item, detail };
}

const CATALOG = [
    catalogEntry(1, {
        summary: "Example with metadata and download variants",
        provider: "NEXTGGTECH",
        version: "1.0",
        homepageUrl: "https://github.com/NEXTGGTECH/ASLM-NodeJS-Example-Module",
        details: [
            { text: "Catalog detail", icon: "module", showInCatalog: true },
            { text: "Detail panel only" },
        ],
        tags: [{
            text: "Example tag",
            icon: "module",
            backgroundColor: "accent",
            textColor: "#FFFFFF",
            showInCatalog: true,
        }],
        variants: [
            { title: "Variant 1" },
            { title: "Variant 2", summary: "Example default" },
            { title: "Variant 3", size: 2048, hasSize: true },
        ],
        defaultVariantIndex: 1,
        blocks: [
            { id: "note", title: "Example note", format: "text", content: "Example text" },
            { id: "markdown", title: "Markdown", format: "markdown", content: "- Example item", sortOrder: 1 },
        ],
    }),
    catalogEntry(2, { variants: [{ title: "Variant 1", size: 1024, hasSize: true }, { title: "Variant 2" }] }),
    catalogEntry(3),
    catalogEntry(4, { details: [
        { icon: "module" },
        { text: "Text detail", showInCatalog: true },
    ] }),
    catalogEntry(5, { tags: [
        { icon: "module", showInCatalog: true },
        { text: "Text tag" },
    ] }),
    catalogEntry(6, { variants: [{ title: "Variant 1" }] }),
    catalogEntry(7, { blocks: [
        { id: "html", title: "HTML", format: "html", content: "<p>Example text</p>" },
    ] }),
    catalogEntry(8),
    catalogEntry(9),
    catalogEntry(10),
];


// Bridge operations

// Return the protocol envelope with the fields for one operation.
function response(fields) {
    return { protocolVersion: PROTOCOL_VERSION, success: fields.error === undefined, ...fields };
}

// Apply the title search and both filters, keeping the controls available even for an empty result.
function listItems(request) {
    const query = String(request.queryText || "").trim().toLowerCase();
    const selected = request.filters || [];
    const items = CATALOG.map(({ item }) => item).filter((item) =>
        item.title.toLowerCase().includes(query)
        && (!selected.includes("with-tags") || item.tags)
        && (!selected.includes("with-variants") || item.variantCount)
    );
    const filters = FILTERS.map((option) => ({ ...option, selected: selected.includes(option.key) }));
    const fields = { items, filters };
    if (items.some((item) => item.tags || item.details)) fields.resources = FIELD_RESOURCES;
    return response(fields);
}

// Answer one ASLM request using the numbered catalog.
function dispatch(request) {
    const operation = String(request.operation || "").trim().toLowerCase();
    if (operation === "list_categories") {
        const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
        return response({ categories: manifest.downloadsBridge.categories });
    }

    const categoryId = String(request.categoryId || "").trim();
    if (categoryId && categoryId !== CATEGORY_ID) return response({ error: `Unknown categoryId: '${categoryId}'` });
    if (operation === "list_items") return listItems(request);

    // ASLM describes a catalog item by its key and resolves an installation by the selected variant's key.
    const resourceKey = String(request.resourceKey || "").trim();
    if (operation === "describe_item") {
        const entry = CATALOG.find(({ item }) => item.resourceKey === resourceKey);
        if (entry) {
            const fields = { itemDetail: entry.detail };
            if (entry.detail.tags || entry.detail.details) fields.resources = FIELD_RESOURCES;
            return response(fields);
        }
    } else if (operation === "resolve_install" || operation === "resolve_uninstall") {
        const found = CATALOG.some(({ detail }) => detail.resourceKey === resourceKey
            || detail.variants?.some((variant) => variant.resourceKey === resourceKey));
        if (found) {
            const action = operation === "resolve_install" ? "install" : "uninstall";
            return response({ error: `Example entries have no files to ${action}.` });
        }
    } else {
        return response({ error: `Unknown operation: '${operation}'` });
    }
    return response({ error: `Unknown resourceKey: '${resourceKey}'` });
}


// CLI entry point

// Read one request and write a single JSON response, including for malformed input.
async function runCli() {
    let result;
    try {
        let raw = "";
        process.stdin.setEncoding("utf8");
        for await (const chunk of process.stdin) raw += chunk;

        const request = JSON.parse(raw);
        if (request && typeof request === "object" && !Array.isArray(request)) {
            result = dispatch(request);
        } else {
            result = response({ error: "Expected a JSON object." });
        }
    } catch (err) {
        result = response({ error: err.message });
    }

    process.stdout.write(JSON.stringify(result) + "\n");
    return 0;
}

module.exports = { CATALOG, CATEGORY_ID, PROTOCOL_VERSION, dispatch, runCli };
