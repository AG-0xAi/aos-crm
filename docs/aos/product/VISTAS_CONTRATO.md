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

The 2.51 upgrade creates the table and then, once per workspace, gives every hand-made team view an `INCOMPLETE` contract and creates a task: «Esta vista no tiene contrato: decláralo o se archivará», followed by the view name. With archiving off the title is «Esta vista no tiene contrato: decláralo». The owner is the creator if still a member, otherwise the first admin. With no admin, the contract has no owner and the task no assignee.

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

## Frescura y archivado

Delivery 3. It replaces three things said above: the status no longer waits for a save, the task is no longer recognised by its body, and `lastDataChangeAt` is filled in.

**Daily check.** `ViewContractFreshnessCronJob` runs once a day (04:00 UTC) on every active workspace and reviews each contract that is not `ARCHIVED`. `cron:register:all` registers it, so run that command after deploying. If one workspace fails, the others go on, and the log carries only its id and the type of the error.

| Status | When |
| --- | --- |
| `INCOMPLETE` | An event has no active trigger, or the contract was never declared (upgrade backfill) |
| `STALE` | Nothing is missing, and the data has not changed for more than `expectedFreshnessDays` |
| `VALID` | Neither of the above |
| `ARCHIVED` | See below. The check does not look at it again |

**Freshness is that of the whole object.** `lastDataChangeAt` is the latest creation, edit or deletion of any record of the view's object. The filters of the view are not evaluated, so a view of won deals counts as fresh when any deal changes. An object without records is never `STALE`. For a view of tasks, tasks created by the system do not count.

Saving a contract gives `VALID` or `INCOMPLETE`, as before. `STALE` only comes from the daily check.

**One task per contract.** The contract keeps the id of its task (`taskId`).

- While the contract needs attention, the open task is updated in place. Its title and body are rewritten only when there is something new to say, and then what the owner wrote in the body is lost. The assignee changes only when the owner of the contract does.
- When the contract becomes `VALID`, or is saved as `VALID`, the open task is marked done with a last line that says why.
- A task is open while it is not deleted and its status is not final. Select options carry no "final" mark, so the order decides: `DONE` and every option placed after it are final. If the workspace removed `DONE`, only its last option is. The first final status is the one used to close a task. Keep statuses that still need work before `DONE`.
- A task the owner finished or deleted is not reopened. A new one is created when the contract next changes to `INCOMPLETE`, `STALE` or `ARCHIVED`, or when the options of a select change.
- If the owner is no longer a member, the task has no assignee.

**Select options.** When an option of a `SELECT` or `MULTI_SELECT` field is removed or its value renamed, the task of each team view that uses the field names the field and the options. It counts as used in a filter, the group by, the kanban field, or the fields of the contract. This covers GraphQL, REST, the AI tools and app syncs. The status does not change, and if writing the task fails the field still changes and the failure is logged. A new label alone gives no warning.

**Archiving.** The check archives:

- a contract that has been `INCOMPLETE` for more than `VIEW_CONTRACT_ARCHIVE_AFTER_DAYS` days (default 14, `0` disables it), counted in UTC days from when it became `INCOMPLETE`. Saving it still `INCOMPLETE` does not restart the count. From three days before, its open task says the date;
- a contract whose `expiresOn` has passed, whatever the variable says.

The view becomes `UNLISTED` and is not deleted. Only its creator can see an unlisted view, so the owner of the contract becomes its creator. A standard view that someone gave a contract is archived too.

**Task texts.** The tasks of a contract that is missing something mention archiving only when it is on, that is, when `VIEW_CONTRACT_ARCHIVE_AFTER_DAYS` is greater than `0`. The beta starts with it off (`0`). The texts use the value at the moment they are written: changing the variable does not rewrite an open task until there is something else to say. A view archived because its contract expired still gets a task that says so, with any value.

**Restoring.** The owner publishes the view and sends a contract in the same call: `update_view` with `visibility: "WORKSPACE"` and `contract`. The contract goes back to `VALID` or `INCOMPLETE`. A contract whose `expiresOn` has already passed is refused with `INVALID_VIEW_DATA`, on this and on any other save, so an expired view needs a later date or none, and its task says so. The day of `expiresOn` itself still counts as valid. The AI tools refuse to publish an archived view without a contract. The interface accepts it while `VIEW_CONTRACT_ENFORCED_IN_UI` is `false`: the view is back in the team list, but its contract stays `ARCHIVED`.

**Before deploying.** The contracts written by the 2a backfill are archived 14 days after they became `INCOMPLETE`, that is, 14 days after the 2a deploy unless someone declares them. If this delivery is deployed later than that, the first check archives them at once, without the three days of warning. To avoid it, set `VIEW_CONTRACT_ARCHIVE_AFTER_DAYS` to `0` or a higher number first.

**Upgrade.** The 2.51 step `1795600000001` adds the columns to `core."viewContract"` and links each `INCOMPLETE` contract to its open task, once. Tasks written by a save are found by their body line. Those of the backfill have no body, so they are found by their exact title, with or without «o se archivará», and one whose view was renamed since is not linked. If a contract had several open tasks, the newest is linked and the others stay open. A linked task is not rewritten, so the notes of its owner stay, until there is something it does not say yet: other events without a trigger, or the archive date. `down()` of `AddViewContractTaskFastInstanceCommand` drops the columns.

## Not in this delivery

- 2b: the skills that teach agents to declare contracts, the registry view and the contract form.
- A notice in the view itself when its contract is `STALE` or `INCOMPLETE`.
- Freshness of the filtered records only.
