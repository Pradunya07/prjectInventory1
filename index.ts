// index.ts
import { GoogleGenAI } from '@google/genai';
import * as dotenv from 'dotenv';
import * as readline from 'readline';
import { checkInventory, calculateTransitTime, executeTransfer } from './erp';

dotenv.config();
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const askHuman = (query: string): Promise<string> => new Promise((resolve) => rl.question(query, resolve));

const agentSchema = {
    type: "OBJECT",
    properties: {
        thought: { type: "STRING" },
        action: { type: "STRING" },
        action_input: { type: "STRING", description: "Use comma separation for multiple args, e.g., 'Mumbai,Pune,500'" }
    },
    required: ["thought", "action", "action_input"]
};

const tools: Record<string, (input: string) => string> = {
    check_inventory: (location: string) => checkInventory(location),
    calculate_transit: (route: string) => {
        const parts = route.split(',');
        return calculateTransitTime(parts[0].trim(), parts[1].trim());
    },
    execute_transfer: (input: string) => {
        const parts = input.split(',');
        if (parts.length !== 3) return "Error: Input must be 'Origin,Destination,Quantity'.";
        return executeTransfer(`${parts[0]},${parts[1]}`, parts[2]);
    }
};

// Helper function to pause execution
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

async function runAgent(userPrompt: string) {
    console.log(`\n==================================================`);
    console.log(`[USER GOAL]: ${userPrompt}`);
    console.log(`==================================================\n`);

    const systemInstruction = `You are FurWalk, an autonomous logistics AI agent.
    You have access to the following tools:
    - check_inventory(location): Returns stock levels for a city.
    - calculate_transit(route): Returns transit time. Input MUST be "Origin,Destination".
    - execute_transfer(data): Moves stock. Input MUST be "Origin,Destination,Quantity".

    RULES:
    1. To fix a shortage, you must check inventory, calculate transit time, AND execute the transfer.
    2. If a tool returns an error, adjust your thinking and try again.
    3. When the task is complete, use 'final_answer' and put the summary in 'action_input'.`;

    let history = `User: ${userPrompt}\n`;
    let iteration = 1;
    const MAX_LOOPS = 6; 

    while (iteration <= MAX_LOOPS) {
        console.log(`\n--- Iteration ${iteration} ---`);
        
        try {
            // --- SECTION: API CALL WITH EXPONENTIAL BACKOFF ---
            let responseText = null;
            let retries = 3;
            let delayMs = 2000;

            while (retries > 0) {
                try {
                    const response = await ai.models.generateContent({
                        model: 'gemini-2.5-flash',
                        contents: history,
                        config: {
                            systemInstruction: systemInstruction,
                            responseMimeType: "application/json",
                            responseSchema: agentSchema,
                            temperature: 0.1, 
                        }
                    });
                    responseText = response.text;
                    break; // Success!
                } catch (apiError: any) {
                    // Check for 503 (Overloaded) or 429 (Rate Limit)
                    if (apiError.status === 503 || apiError.status === 429) {
                        console.log(`\n  [NETWORK] API busy (Error ${apiError.status}). Retrying in ${delayMs/1000}s...`);
                        await delay(delayMs);
                        retries--;
                        delayMs *= 2; // Double the wait time for next try
                    } else {
                        throw apiError; // Fatal error
                    }
                }
            }

            if (!responseText) throw new Error("API failed after maximum retries.");
            const parsedData = JSON.parse(responseText);

            console.log(`🧠 Thought: ${parsedData.thought}`);
            console.log(`🛠️  Action: ${parsedData.action} ("${parsedData.action_input}")`);

            // --- SECTION: HANDLE FINAL ANSWER ---
            if (parsedData.action === 'final_answer') {
                console.log(`\n✅ [FINAL RESULT]: ${parsedData.action_input}\n`);
                rl.close();
                break;
            }

            // --- SECTION: TOOL EXECUTION & SAFETY GATE ---
            let observation = "";

            if (parsedData.action === 'execute_transfer') {
                console.log(`\n🚨 [SAFETY GATE]: The Agent wants to execute a real-world action: ${parsedData.action_input}`);
                const approval = await askHuman(`Type 'y' to approve or 'n' to reject: `);
                
                if (approval.toLowerCase() !== 'y') {
                    observation = "Execution REJECTED by Human Supervisor. Do not move the stock. Inform the user.";
                    console.log(`🛑 Action Aborted by User.`);
                } else {
                    observation = tools[parsedData.action](parsedData.action_input);
                    console.log(`👁️  Observation: ${observation}`);
                }
            } else {
                // Execute Read-Only tools (Inventory/Transit)
                const selectedTool = tools[parsedData.action];
                if (selectedTool) {
                    observation = selectedTool(parsedData.action_input);
                    console.log(`👁️  Observation: ${observation}`);
                } else {
                    observation = `Error: Tool '${parsedData.action}' does not exist.`;
                    console.log(`⚠️  ${observation}`);
                }
            }

            // --- SECTION: MEMORY UPDATE ---
            // We feed the action and the result back into the history for the next iteration
            history += `Agent Action: ${parsedData.action}(${parsedData.action_input})\n`;
            history += `Observation: ${observation}\n`;

            iteration++;

        } catch (error) {
            console.error("Critical Engine Failure:", error);
            rl.close();
            break;
        }
    }

    if (iteration > MAX_LOOPS) {
        console.log("\n❌ [ERROR]: Agent reached maximum loop limit.");
        rl.close();
    }
}

runAgent("Pune is completely out of server racks. We need 500 racks immediately. Check if Mumbai has enough, and if so, initiate a freight transfer to send 500 units from Mumbai to Pune.");