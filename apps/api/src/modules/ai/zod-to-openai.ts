/**
 * Converts zod schemas of registered tools into OpenAI function-calling tool
 * definitions (JSON Schema subset). Zod v3 exposes _def shape; we build
 * schemas from a small whitelist of primitives to keep the JSON Schema tight.
 */
import type { ToolDefinition } from '@nutricloud/mcp-tools';
import { z } from 'zod';

interface JsonSchema {
  type: string;
  description?: string;
  enum?: string[];
  items?: JsonSchema;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  additionalProperties?: false;
  default?: unknown;
  minimum?: number;
  maximum?: number;
}

function zodToJson(schema: z.ZodTypeAny): JsonSchema {
  const def = (schema as unknown as { _def: { typeName: string; [k: string]: unknown } })._def;
  switch (def.typeName) {
    case 'ZodString': return { type: 'string' };
    case 'ZodNumber':
      return { type: 'number' };
    case 'ZodBoolean': return { type: 'boolean' };
    case 'ZodDate': return { type: 'string', description: 'ISO date' };
    case 'ZodEnum': return { type: 'string', enum: (def.values as string[]) };
    case 'ZodOptional': return zodToJson((def.innerType as z.ZodTypeAny));
    case 'ZodDefault': {
      const inner = zodToJson((def.innerType as z.ZodTypeAny));
      return { ...inner, default: (def.defaultValue as () => unknown)() };
    }
    case 'ZodCoerce': return zodToJson((def.innerType as z.ZodTypeAny));
    case 'ZodArray':
      return { type: 'array', items: zodToJson((def.type as z.ZodTypeAny)) };
    case 'ZodObject': {
      const shape = (def.shape as Record<string, z.ZodTypeAny>);
      const properties: Record<string, JsonSchema> = {};
      const required: string[] = [];
      for (const [key, sub] of Object.entries(shape)) {
        properties[key] = zodToJson(sub);
        const subDef = (sub as unknown as { _def: { typeName: string } })._def;
        if (subDef.typeName !== 'ZodOptional' && subDef.typeName !== 'ZodDefault') required.push(key);
      }
      return { type: 'object', properties, required: required.length ? required : undefined, additionalProperties: false };
    }
    default:
      return { type: 'string' };
  }
}

export function toolToOpenAi(tool: ToolDefinition): unknown {
  return {
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description + (tool.requireConfirmation ? ' [requires explicit user confirmation before executing]' : ''),
      parameters: zodToJson(tool.inputSchema as z.ZodTypeAny),
    },
  };
}

export function zodToJsonSchemaTools(tools: ToolDefinition[]): unknown[] {
  return tools.map(toolToOpenAi);
}
