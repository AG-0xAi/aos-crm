# Views through the API

View tools are called through MCP (`/mcp`, `execute_tool`). Writes need the `VIEWS` permission. Every tool is scoped to the workspace of the token, and another member's `UNLISTED` view cannot be read with `get_view` nor changed.

## Tools

| Tool | Reads | Writes |
| --- | --- | --- |
| `get_views` | List: id, name, object, type, icon, visibility, position | |
| `get_view` | Full configuration of one view (below) | |
| `get_view_query_parameters` | Filter and sort of a view as record query parameters | |
| `get_view_fields`, `get_view_filters`, `get_view_sorts` | The entries of one kind | |
| `upsert_complete_view` | | Creates a view, or updates it when `id` is given. Returns the full configuration |
| `update_view` | | Same properties as `upsert_complete_view`, `id` required. Returns the full configuration |
| `create_view` | | Creates a view |
| `delete_view` | | Deletes a view |
| `create_view_field`, `update_view_field`, `delete_view_field`, `create_many_view_fields`, `update_many_view_fields` | | Columns, one by one |
| `create_view_filter`, `create_many_view_filters`, `update_view_filter`, `delete_view_filter` | | Filters, one by one |
| `create_view_sort`, `create_many_view_sorts`, `update_view_sort`, `delete_view_sort` | | Sorts, one by one |

## `get_view`

Input: `{ "id": "<view id>" }`.

Returns `id`, `name`, `objectMetadataId`, `type`, `icon`, `visibility`, `mainGroupByFieldName`, `groups` (visible ones, in order), `kanbanAggregateOperation`, `kanbanAggregateOperationFieldName`, `calendarLayout`, `calendarFieldName`, `calendarEndFieldName`, `fields` (`position`, `isVisible`, `size`), `filters`, `filterGroups` and `sorts` (in priority order). Unset values are `null`.

## `upsert_complete_view` and `update_view`

Properties: `name`, `icon`, `type`, `visibility`, `mainGroupByFieldName`, `kanbanAggregateOperation`, `kanbanAggregateOperationFieldName`, `calendarLayout`, `calendarFieldName`, `calendarEndFieldName`, `fields`, `filters`, `sorts`. `objectNameSingular` is required to create; on update it must match the view's object if sent.

- Omitted properties are left untouched.
- `fields`, `filters` and `sorts` replace all existing entries of that kind; `[]` clears them. The array order is the column position and the sort priority.
- Changing `mainGroupByFieldName` recreates the view groups from the options of the new field.
- A change that cannot be applied returns `success: false` with an error code and the reason (for example `INVALID_VIEW_DATA: Kanban view must have a main group by field`), and nothing is written. This includes unknown fields, a group-by field that is not `SELECT`, a calendar field that is not a date, a type the view cannot take (for example `KANBAN` without a group-by field), and `UNLISTED` without a user identity (API keys).

An unknown property in the arguments is refused earlier, by the tool's input schema: the call fails with the schema message and no error code.

Standard views (the seeded "All ..." ones) keep their original columns and store changes as overrides. Reads return, and writes are validated against, the resulting values. If an override points at a deleted field, a write that replaces that field (for example a new group-by) is accepted. A write that leaves the deleted field in the overrides still fails, as it did before, with the server's missing-field error.

## Example: regroup a kanban by `stage`

```json
{
  "toolName": "upsert_complete_view",
  "arguments": {
    "id": "<view id>",
    "mainGroupByFieldName": "stage"
  }
}
```

Result (shortened):

```json
{
  "id": "<view id>",
  "type": "KANBAN",
  "mainGroupByFieldName": "stage",
  "groups": [
    { "id": "<group id>", "fieldValue": "NEW", "position": 0 },
    { "id": "<group id>", "fieldValue": "SCREENING", "position": 1 }
  ]
}
```
