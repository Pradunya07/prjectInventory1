// erp.ts

// 1. Strict typing for our DB to prevent bad mutations
interface InventoryItem {
    city: string;
    item: string;
    qty: number;
    status: string;
}

// 2. Using let/const properly with a typed Record
const inventoryDB: Record<string, InventoryItem> = {
    "PUN-01": { city: "Pune", item: "Server Racks", qty: 0, status: "Depleted" },
    "BOM-02": { city: "Mumbai", item: "Server Racks", qty: 1200, status: "Optimal" },
    "BLR-03": { city: "Bangalore", item: "GPU Clusters", qty: 45, status: "Low" }
};

const transitDB: Record<string, Record<string, number>> = {
    "Mumbai": { "Pune": 4, "Bangalore": 24 },
    "Bangalore": { "Pune": 18, "Mumbai": 24 },
    "Pune": { "Mumbai": 4, "Bangalore": 18 }
};

// Helper function to dynamically update the text status based on numbers
function recalculateStatus(qty: number): string {
    if (qty <= 0) return "Depleted";
    if (qty < 100) return "Low";
    return "Optimal";
}

export function checkInventory(location: string): string {
    console.log(`\n  [ERP Query] -> Fetching inventory for ${location}...`);
    
    for (const [id, data] of Object.entries(inventoryDB)) {
        if (data.city.toLowerCase() === location.toLowerCase()) {
            return `Location: ${data.city} (ID: ${id}) | Item: ${data.item} | Qty: ${data.qty} | Status: ${data.status}`;
        }
    }
    return `Error: No facility found in ${location}.`;
}

export function calculateTransitTime(origin: string, destination: string): string {
    console.log(`\n  [ERP Query] -> Calculating logistics from ${origin} to ${destination}...`);
    const o = origin.charAt(0).toUpperCase() + origin.slice(1).toLowerCase();
    const d = destination.charAt(0).toUpperCase() + destination.slice(1).toLowerCase();

    if (transitDB[o] && transitDB[o][d]) {
        return `Estimated transit time from ${o} to ${d} is ${transitDB[o][d]} hours.`;
    }
    return `Error: No route between ${origin} and ${destination}.`;
}

export function executeTransfer(route: string, qtyString: string): string {
    const parts = route.split(',');
    if (parts.length !== 2) return "Error: Route must be 'Origin,Destination'.";
    
    const originCity = parts[0].trim().toLowerCase();
    const destCity = parts[1].trim().toLowerCase();
    const transferQty = parseInt(qtyString, 10);

    if (isNaN(transferQty) || transferQty <= 0) return "Error: Quantity must be a valid positive number.";

    // 3. Dynamically find the correct database keys based on city name
    let originKey: string | null = null;
    let destKey: string | null = null;

    for (const [key, data] of Object.entries(inventoryDB)) {
        if (data.city.toLowerCase() === originCity) originKey = key;
        if (data.city.toLowerCase() === destCity) destKey = key;
    }

    if (!originKey) return `Error: Origin city '${parts[0]}' not found in database.`;
    if (!destKey) return `Error: Destination city '${parts[1]}' not found in database.`;

    // 4. Safety Guardrail: Prevent negative inventory
    if (inventoryDB[originKey].qty < transferQty) {
        return `Error: Insufficient stock at ${parts[0]}. Available: ${inventoryDB[originKey].qty}, Requested: ${transferQty}.`;
    }

    console.log(`\n  [ERP WARNING] -> INITIATING PHYSICAL FREIGHT TRANSFER: ${transferQty} units from ${parts[0]} to ${parts[1]}...`);
    
    // 5. The Actual Database Mutation
    inventoryDB[originKey].qty -= transferQty;
    inventoryDB[destKey].qty += transferQty;

    // Recalculate text statuses based on new numbers
    inventoryDB[originKey].status = recalculateStatus(inventoryDB[originKey].qty);
    inventoryDB[destKey].status = recalculateStatus(inventoryDB[destKey].qty);

    // Return the updated state so the AI Agent "Observes" the successful change
    return `SUCCESS: ${transferQty} units transferred. NEW BALANCES -> ${parts[0]}: ${inventoryDB[originKey].qty} (${inventoryDB[originKey].status}), ${parts[1]}: ${inventoryDB[destKey].qty} (${inventoryDB[destKey].status}).`;
}