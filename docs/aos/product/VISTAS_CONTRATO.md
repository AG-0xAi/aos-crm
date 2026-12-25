# View contracts

A team view (visibility `WORKSPACE`) carries a contract that says what it is for, where its data comes from and who keeps it up to date. This is delivery 2a, the server side. The contract lives in its own table, `core."viewContract"`, one row per view and workspace, and is deleted with the view.

## Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `purpose` | yes | What the view is for |
| `universe` | yes | `objectNameSingular` (must be the object of the view) and `filterDescription` |
| `fieldSources` | yes, at least one | Per field: `fieldName`, `source` (`MANUAL`, `AGENT`, `WORKFLOW`, `INTEGRATION`, `FORMULA`) and an optional `note` |
| `events` | yes, may be `[]` | Per event: `eventName`, `fieldNames` it writes and an optional `responsible` (`AGENT`, `WORKFLOW` or `INTEGRATION`, with a `reference`) |
| `responsible` | yes | `type` (`AGENT`, `SKILL` or `WORKFLOW`) and `reference`, an id or a name |
| `ownerWorkspaceMemberId` | yes | Workspace member who answers for the view |
| `expectedFreshnessDays` | no, default 7 | Days without data changes after which the view is stale |
| `expiresOn` | no | Expiry date, `YYYY-MM-DD` |

The server sets `status`, `lastReviewedAt` (each time the contract is saved) and `lastDataChangeAt` (empty until delivery 3).

## Rules

**When it is required.** A write that leaves a view as `WORKSPACE` fails with `VIEW_CONTRACT_REQUIRED` when the view has no contract and none is sent. The message lists what is missing and nothing is written. A view that already has a contract, whatever its status, can be edited without sending it again.

**What is checked.** Every field named exists on the view's object, the owner is a member of the workspace, and the agents, skills and workflows named exist. Otherwise the write fails with `INVALID_VIEW_DATA` and nothing is written.

**Triggers.** Each event needs one of these:

- an active workflow, or an active agent trigger, on that record event. If the event names a `responsible`, only that agent or workflow counts;
- a named `responsible` agent or workflow with an active CRON trigger;
- a named `responsible` of type `INTEGRATION`, accepted as declared.

A business label such as `proposal sent` is not a record event, so only the last two can cover it.

If an event has none, the view is saved, the contract is `INCOMPLETE` and the owner gets a task that names the view and the events. The contract and the task are written in one transaction. Saving again with the same events uncovered reuses the open task of that view, and hands it to the new owner if the owner changed. The task is recognised by the line of its body that names the view and the events. A finished or deleted task does not count. The status is computed when the contract is saved: activating a trigger later does not change it until the contract is saved again.

**If storing the contract fails** after the view was written, a new view is removed and a view being published goes back to its previous visibility. Its other edits in the same call stay.

**Exempt.**

- `UNLISTED` views. They cannot have a contract either: publish the view and send the contract in the same call.
- App installs and other system builds. Editing an app's team view by hand is not exempt.
- Views of the standard application, and the views the engine creates with an object (its index and its record page fields).
- `upsertViewWidget`, which edits the views behind dashboard widgets, in this delivery. Creating a `WORKSPACE` widget view with the AI tools does need a contract.

## Interface: `VIEW_CONTRACT_ENFORCED_IN_UI`

The AI tools always enforce the contract. The GraphQL and REST view mutations enforce it only when `VIEW_CONTRACT_ENFORCED_IN_UI` is `true` (default `false`).

Leave it `false` until delivery 2b. Those mutations do not accept a contract yet, so with `true` nobody can create a team view from the interface, and an existing one can only be edited once it has a contract. GraphQL errors carry `subCode: VIEW_CONTRACT_REQUIRED`. REST answers 400 with that `code`.

## Tools

| Tool | Use |
| --- | --- |
| `create_view`, `upsert_complete_view`, `update_view` | Accept `contract` |
| `set_view_contract` | Sets or replaces the contract of a team view. Returns `status` and `missingTriggers`. Needs the `VIEWS` permission |
| `get_view_contract` | Contract of one view, `null` when it has none |
| `get_view` | Includes `contract`, `null` when it has none |
| `list_view_contracts` | Team views with status and owner. `status` filters by `VALID`, `INCOMPLETE`, `STALE`, `ARCHIVED` or `NONE` |
| `list_views_by_event` | Team views that declare an event, with owner and fields. The name must match exactly |

Errors of `create_view` now start with their code, as in the other two write tools.

Create a team view with `upsert_complete_view`:

```json
{
  "objectNameSingular": "opportunity",
  "name": "Proposals to follow up",
  "contract": {
    "purpose": "Decide which proposals to chase this week",
    "universe": {
      "objectNameSingular": "opportunity",
      "filterDescription": "Open opportunities with a proposal sent"
    },
    "fieldSources": [
      { "fieldName": "stage", "source": "AGENT", "note": "Written from the chat" },
      { "fieldName": "amount", "source": "MANUAL" }
    ],
    "events": [
      {
        "eventName": "opportunity.updated",
        "fieldNames": ["stage"],
        "responsible": { "type": "AGENT", "reference": "sales-agent" }
      }
    ],
    "responsible": { "type": "AGENT", "reference": "sales-agent" },
    "ownerWorkspaceMemberId": "<workspace member id>"
  }
}
```

Ask which views depend on an event with `list_views_by_event` and `{ "eventName": "opportunity.updated" }`:

```json
{
  "views": [
    {
      "viewId": "<view id>",
      "viewName": "Proposals to follow up",
      "contractStatus": "VALID",
      "ownerWorkspaceMemberId": "<workspace member id>",
      "fieldNames": ["stage"]
    }
  ]
}
```

## Existing views

The 2.51 upgrade creates the table and then, once per workspace, gives every hand-made team view an `INCOMPLETE` contract and creates a task: «Esta vista no tiene contrato: decláralo o se archivará», followed by the view name. The owner is the creator if still a member, otherwise the first admin. With no admin, the contract has no owner and the task no assignee.

A hand-made team view is one that is not exempt, belongs to the workspace's own custom application, is on an active object, is not of a widget type, is not shown by any page layout widget and is not the initial "All ..." view the server adds to each object. So these get neither a contract nor a task:

- views of installed apps;
- views behind widgets, in dashboards or record pages. A hand-made view that a widget also shows counts as a widget view;
- views of a widget type (`TABLE_WIDGET`, `KANBAN_WIDGET`, `LIST_WIDGET`, `CALENDAR_WIDGET`, `FIELDS_WIDGET`) whose widget was deleted;
- views of a deactivated object;
- the initial "All ..." view of each object, even if someone edited it later.

The ones that are team views still appear in `list_view_contracts`, with status `NONE`, and the AI tools ask for a contract when someone edits them.

The tasks take the default status of the workspace, so the step also works where the `TODO` option was replaced. They do not start workflows or webhooks.

If one task cannot be created, the step fails for that workspace and writes nothing there: no contracts, no tasks, no marker. The next `upgrade` tries again.

`down()` of `AddViewContractFastInstanceCommand` deletes the tasks the step created, whatever their state, then the markers, and drops the table. The step can then run again and still leave one task per view. Each marker keeps the ids of its tasks, so tasks written by people or by a contract save are not touched.

## Not in this delivery

- 2b: the skills that teach agents to declare contracts, the registry view and the contract form.
- 3: the daily freshness check (`STALE`, `lastDataChangeAt`), the warning when the options of a select change, and archiving (`ARCHIVED`) after 14 days.
