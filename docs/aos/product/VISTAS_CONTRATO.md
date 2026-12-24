# View contracts

A team view (visibility `WORKSPACE`) carries a contract that says what it is for, where its data comes from and who keeps it up to date. This covers deliveries 2a, the server side, and 2b, the interface and Betty's skills. The contract lives in its own table, `core."viewContract"`, one row per view and workspace, and is deleted with the view.

## Fields

| Field | Required | Meaning |
| --- | --- | --- |
| `purpose` | yes | What the view is for |
| `universe` | yes | `objectNameSingular` (must be the object of the view) and `filterDescription` |
| `fieldSources` | yes, at least one | Per field: `fieldName`, `source` (`MANUAL`, `AGENT`, `WORKFLOW`, `INTEGRATION`, `FORMULA`) and an optional `note` |
| `events` | yes, may be `[]` | Per event: `eventName`, `fieldNames` it writes and an optional `responsible` (`AGENT`, `WORKFLOW` or `INTEGRATION`, with a `reference`) |
| `responsible` | yes | `type` (`AGENT`, `SKILL` or `WORKFLOW`) and `reference`, an id or a name |
| `ownerWorkspaceMemberId` | only without a user | Workspace member who answers for the view. By default, the member who sends the contract. An API key or an app has no member, so it must name one |
| `expectedFreshnessDays` | no, default 7 | Days without data changes after which the view is stale |
| `expiresOn` | no | Expiry date, `YYYY-MM-DD` |

The server sets `status`, `lastReviewedAt` (each time the contract is saved) and `lastDataChangeAt` (empty until delivery 3).

## Rules

**When it is required.** Only when a write creates a view as `WORKSPACE` or takes one from `UNLISTED` to `WORKSPACE`. Without a contract it fails with `VIEW_CONTRACT_REQUIRED`, the message lists what is missing and nothing is written. The rule is the same for the AI tools, GraphQL and REST.

A view that already is `WORKSPACE` can be edited without a contract, whatever the status of its own or even if it has none: name, layout, fields, filters, sorts and grouping. This includes the initial "All ..." view of each object. A view that kept its contract while it was personal can be shared again without sending it.

**Who owns it.** A contract without an owner belongs to the member who sends it. Saving a contract replaces the whole of it, so send the current owner again to keep it.

**What is checked.** Every field named exists on the view's object, the owner is a member of the workspace, and the agents, skills and workflows named exist. Otherwise the write fails with `INVALID_VIEW_DATA` and nothing is written. The interface shows the first item refused, in the language of the user.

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
- Views behind dashboard widgets, recognised by their type: `TABLE_WIDGET`, `KANBAN_WIDGET`, `LIST_WIDGET`, `CALENDAR_WIDGET` or `FIELDS_WIDGET`. This covers `createView`, the AI tools and `upsertViewWidget`. A view of another type needs a contract even if a widget shows it.

## Interface

### Sharing a view

Choosing «Equipo» in the visibility of a personal view opens the contract form. The view is shared and its contract saved in one call, `setViewContract` with `shouldPublish: true`. If the server refuses the contract, the view stays personal and the form keeps what was written. «Contrato» in the view options opens the same form for a team view. Personal views never show it.

- The form asks for the source of every visible field and starts with none chosen. It also asks who maintains the view (`responsible`), because the server requires it.
- The owner starts as the current member. An owner who is no longer a member counts as missing, so another one has to be chosen.
- An agent or workflow that no longer has an active trigger still shows its name if the contract uses it.
- The form can be closed at any time, also while it loads or when it could not be loaded.
- Only agents and workflows with an active trigger can be picked for an event, plus «Integración».
- Before saving, the form asks the server which events have no active trigger, with the rules of the save. If there are any, it says that the contract will be Incomplete and who gets the task. If the check fails, it says so and still lets the user save.
- A new view starts personal, even when it is created from a team view. Before, it copied the visibility of that view.
- Editing a team view that has no contract is saved as usual and does not open the form.

### «Contratos de vista»

A screen in Settings for members with the `VIEWS` permission. It lists the team views with object, owner, status, last data change, last review and a link, and filters by status and object. "—" means there is no value: the last data change stays empty until delivery 3. «Sin contrato» marks a team view without one. Views behind dashboard widgets only appear if they have a contract.

### GraphQL

All of these need the `VIEWS` permission and only see the caller's workspace. The contract goes through the same schema and the same `ViewContractService` as the AI tools.

| Operation | Use |
| --- | --- |
| `viewContracts(status, objectMetadataId)` | Team views with their contract. `status` also accepts `NONE` |
| `viewContract(viewId)` | One contract, `null` when it has none |
| `viewContractResponsibleOptions` | Agents, workflows and skills to choose from, and whether they have an active trigger |
| `viewContractMissingTriggers(events)` | Events that would leave the contract Incomplete, without saving |
| `setViewContract(viewId, contract, shouldPublish)` | Saves the contract and, with `shouldPublish`, shares the view |

### `VIEW_CONTRACT_ENFORCED_IN_UI`

The AI tools always enforce the contract. The GraphQL and REST view mutations enforce it while `VIEW_CONTRACT_ENFORCED_IN_UI` is `true`, the default since delivery 2b. GraphQL errors carry `subCode: VIEW_CONTRACT_REQUIRED`. REST answers 400 with that `code`.

`createView` and `updateView`, in GraphQL and REST, do not take a contract. To create a team view through GraphQL, create it personal and share it with `setViewContract`. An API key cannot own a personal view and REST has no contract endpoint, so neither can create a team view while the variable is `true`: use the AI tools, or set it to `false`.

The integration tests run with the default. The suites whose fixtures are team views made with `createView` call `allowTeamViewsWithoutContract()`, which sets the variable to `false` while they run.

## Skills

`view-building`, `dashboard-building` and `workflow-building` ask for the contract before a team view is published, leave the owner to whoever asks, explain the Incomplete state and check `list_views_by_event` when a workflow writes fields. Existing workspaces get the new content through the 2.51 command `1795500000001`, which rewrites only those three skills. `dashboard-building` creates the view of a table widget as `TABLE_WIDGET`, without a contract, and asks for one only if the list is also wanted as a team view of its own.

## Tools

| Tool | Use |
| --- | --- |
| `create_view`, `upsert_complete_view`, `update_view` | Accept `contract`. Each writes the view and its columns in one migration, so a column that fails leaves nothing behind |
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
    "responsible": { "type": "AGENT", "reference": "sales-agent" }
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

A hand-made team view is one that is not exempt, belongs to the workspace's own custom application, is not shown by any page layout widget and is not the initial "All ..." view the server adds to each object. So these get neither a contract nor a task:

- views of installed apps;
- views behind widgets, in dashboards or record pages. A hand-made view that a widget also shows counts as a widget view;
- the initial "All ..." view of each object, even if someone edited it later.

They still appear in `list_view_contracts`, with status `NONE`, and can be edited without a contract.

These tasks do not start workflows or webhooks.

`down()` of `AddViewContractFastInstanceCommand` drops the table and the markers, so the step can run again. It does not delete the tasks.

## Not in this delivery

- 3: the daily freshness check (`STALE`, `lastDataChangeAt`), the warning when the options of a select change, and archiving (`ARCHIVED`) after 14 days.
