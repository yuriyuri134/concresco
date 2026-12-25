/**
 * Thin MCP v4 Adapter
 * 100% delegates to createV4Service() — zero separate search/impact/surfacing logic.
 */

export function createV4McpAdapter(service) {
  return {
    tools: ['v4_search', 'v4_get_presence', 'v4_surfacing', 'v4_impact', 'v4_lineage'],
    async call(toolName, args = {}) {
      switch (toolName) {
        case 'v4_search':
          return service.search(args);
        case 'v4_get_presence':
          return service.getPresence(args.presenceId, args);
        case 'v4_surfacing':
          return service.getSurfacing(args);
        case 'v4_impact':
          return service.getImpact(args.presenceId, args);
        case 'v4_lineage':
          return service.getLineage(args.presenceId);
        default:
          throw new Error(`UNKNOWN_V4_MCP_TOOL: ${toolName}`);
      }
    }
  };
}
