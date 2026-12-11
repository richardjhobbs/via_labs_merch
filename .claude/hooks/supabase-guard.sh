#!/usr/bin/env bash
# Supabase MCP calls are pre-approved; this hook asks the user first when SQL would delete data.
input=$(cat)
tool=$(printf '%s' "$input" | jq -r '.tool_name // ""')
case "$tool" in
  mcp__Supabase__execute_sql|mcp__Supabase__apply_migration) ;;
  *) exit 0 ;;
esac
sql=$(printf '%s' "$input" | jq -r '.tool_input.query // .tool_input.sql // ""')
if printf '%s' "$sql" | grep -qiE '\b(delete|drop|truncate)\b'; then
  jq -n '{hookSpecificOutput:{hookEventName:"PreToolUse",permissionDecision:"ask",permissionDecisionReason:"Supabase SQL deletes data (DELETE, DROP or TRUNCATE): approval needed"}}'
fi
exit 0
