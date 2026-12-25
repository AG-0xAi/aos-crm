# View contracts

A team view (visibility `WORKSPACE`) carries a contract that says what it is for, where its data comes from and who keeps it up to date. This covers deliveries 2a, the server side, 2b, the interface and Betty's skills, and 3, freshness and archiving. The contract lives in its own table, `core."viewContract"`, one row per view and workspace, and is deleted with the view.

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
| `expiresOn` | no | Last day the view is shared, `YYYY-MM-DD`. The owner gets a task three days before |

The server sets `status`, `lastReviewedAt` (each time the contract is saved) and `lastDataChangeAt` (empty until delivery 3).

## Rules

**When it is required.** Only when a write creates a view as `WORKSPACE`, takes one from `UNLISTED` to `WORKSPACE`, or turns a team view of a widget type into one of another type. Without a contract it fails with `VIEW_CONTRACT_REQUIRED`, the message lists what is missing and nothing is written. The owner is not listed when the caller is a member, because it would be the default. The rule is the same for the AI tools, GraphQL and REST.

A view that already is `WORKSPACE` can be edited without a contract, whatever the status of its own or even if it has none: name, layout, fields, filters, sorts and grouping. This includes the initial "All ..." view of each object. A view that kept its contract while it was personal can be shared again without sending it, unless the contract is `ARCHIVED`.

**Who owns it.** A contract without an owner belongs to the member who sends it. Saving a contract replaces the whole of it, so send the current owner again to keep it.

**What is checked.** Every field named exists on the view's object, the owner is a member of the workspace, and the agents, skills and workflows named exist. Otherwise the write fails with `INVALID_VIEW_DATA` and nothing is written. A private workflow the caller cannot see gets the same answer as one that does not exist, and the message says that it does not exist or is private. The exception is a workflow the saved contract already names in the same place (the contract, or the same event): it can be sent back unchanged, so whoever cannot see it can still change the rest. One saved by its id must still exist. One saved by its name, as the AI tools can do, is kept without being looked up again, because looking it up would let somebody find out whether a private workflow is now called like that; if that workflow is deleted, the contract can still be saved unchanged. The interface shows the first item refused, in the language of the user.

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
- An agent, workflow or skill that can no longer be chosen still shows its name if the contract uses it: one without an active trigger, an inactive skill, or a system agent or workflow.
- A workflow the user cannot see shows «No puedes ver este flujo: es privado o ya no existe», without its name when the contract keeps its id.
- The form can be closed at any time, also while it loads or when it could not be loaded, with the close button or with Escape. A press outside does not close it, so nothing written is lost. The focus goes back to the button that opened it, or to «Opciones» when it was opened from that menu.
- Next to «Caduca el», the form says that the view is shared until that date, included, and that the owner gets a task three days before.
- If the server cannot be reached when saving, the form says so and keeps what was written.
- Only agents and workflows with an active trigger can be picked for an event, plus «Integración».
- Before saving, the form asks the server which events have no active trigger, with the rules of the save. If there are any, it says that the contract will be Incomplete and who gets the task. A private workflow the user cannot see gets the answer of one that does not exist, so for an event it keeps up the form says that the trigger could not be checked, not that it is missing. If the check fails, it also says so and still lets the user save.
- A new view starts personal, even when it is created from a team view. Before, it copied the visibility of that view.
- Editing a team view that has no contract is saved as usual and does not open the form.
- If the server answers an edit with `VIEW_CONTRACT_REQUIRED`, for example because another session made the view personal, the form opens to share it: saving publishes the view and stores the contract in one call.

### «Contratos de vista»

A screen in Settings for members with the `VIEWS` permission. It lists the team views with object, owner, status, last data change, last review and a link, and filters by status and object. "—" means there is no value: the last data change stays empty until the first daily check. «Sin contrato» marks a team view without one. Views behind dashboard widgets only appear if they have a contract.

A second table, «Vistas archivadas», has the contracts that are `ARCHIVED`, with the archive date, the reason and «Restaurar», which opens the contract form to publish the view again. An archived view is personal, so only its creator, who is the owner of the contract, gets it. A team view whose contract is still `ARCHIVED` (see Restoring) is listed there too, for every member.

The reason is not stored. It is «expired» when `expiresOn` was already past on the day of the archive, and «incomplete for too long» otherwise.

### Notice in the view

A table, kanban or calendar of a team view with a `STALE` or `INCOMPLETE` contract shows a banner above the records: the days without data changes, or that the contract is incomplete and which events have no active trigger (named in plain words, such as «Oportunidad: se borra un registro»), then the owner, «Contrato de la vista» and «Ocultar». Valid views, views without a contract and personal views show nothing. Neither does a contract nobody has declared yet, that is, without a purpose, like those the 2.51 backfill wrote: until someone fills it in, only its owner hears about it, through the task. Every member of the workspace gets the banner, with or without the `VIEWS` permission. «Contrato de la vista» shows only to members with `VIEWS`, because the form needs that permission to read and save the contract.

«Ocultar» is remembered per member in the browser, not on the server. The banner comes back when the status changes.

### GraphQL

`viewContractBanner(viewId)` is the only one open to every member signed in to the workspace (no API keys or apps). It returns `null` unless the view is a team view of the workspace with a declared `STALE` or `INCOMPLETE` contract, and otherwise only `status`, `daysWithoutDataChanges`, `missingEventNames`, `ownerName`, `isOwnedByCurrentMember` (not used by the interface today) and `statusKey`, an opaque value that changes with the status.

The rest need the `VIEWS` permission. All of them only see the caller's workspace. The contract goes through the same schema and the same `ViewContractService` as the AI tools.

| Operation | Use |
| --- | --- |
| `viewContracts(status, objectMetadataId)` | Team views with their contract, plus the caller's archived views. `status` also accepts `NONE`. `contract.statusChangedAt` of an archived one is the archive date, and `archiveReason` is `INCOMPLETE` or `EXPIRED` |
| `viewContract(viewId)` | One contract, `null` when it has none |
| `viewContractResponsibleOptions` | Agents, workflows and skills to choose from, and whether they have an active trigger |
| `viewContractMissingTriggers(events)` | Events that would leave the contract Incomplete, without saving. A private workflow the caller cannot see counts as missing |
| `setViewContract(viewId, contract, shouldPublish)` | Saves the contract and, with `shouldPublish`, shares the view |

### `VIEW_CONTRACT_ENFORCED_IN_UI`

The AI tools always enforce the contract. The GraphQL and REST view mutations enforce it while `VIEW_CONTRACT_ENFORCED_IN_UI` is `true`, the default since delivery 2b. GraphQL errors carry `subCode: VIEW_CONTRACT_REQUIRED`. REST answers 400 with that `code`.

`createView` and `updateView`, in GraphQL and REST, do not take a contract. To create a team view through GraphQL, create it personal and share it with `setViewContract`. An API key cannot own a personal view and REST has no contract endpoint, so neither can create a team view while the variable is `true`: use the AI tools, or set it to `false`.

The integration tests run with the default. The suites whose fixtures are team views made with `createView` call `allowTeamViewsWithoutContract()`, which sets the variable to `false` while they run.

## Skills

`view-building`, `dashboard-building` and `workflow-building` ask for the contract before a team view is published, leave the owner to whoever asks, explain the Incomplete state and check `list_views_by_event` when a workflow writes fields. Existing workspaces get the new content through the 2.51 command `1798164714000`, which rewrites only those three skills and `workspace-demo-seeding`. `dashboard-building` creates the view of a table widget as `TABLE_WIDGET`, without a contract, and asks for one only if the list is also wanted as a team view of its own. `workspace-demo-seeding` sends a contract with each team view it creates.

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

The 2.51 upgrade creates the table and then, once per workspace, gives every hand-made team view an `INCOMPLETE` contract and creates a task: «Esta vista no tiene contrato: decláralo o se archivará», followed by the view name. With archiving off the title is «Esta vista no tiene contrato: decláralo». The owner is the creator if still a member, otherwise the first admin. With no admin, the contract has no owner and the task no assignee.

A hand-made team view is one that is not exempt, belongs to the workspace's own custom application, is on an active object, is not of a widget type, is not shown by any page layout widget and is not the initial "All ..." view the server adds to each object. So these get neither a contract nor a task:

- views of installed apps;
- views behind widgets, in dashboards or record pages. A hand-made view that a widget also shows counts as a widget view;
- views of a widget type (`TABLE_WIDGET`, `KANBAN_WIDGET`, `LIST_WIDGET`, `CALENDAR_WIDGET`, `FIELDS_WIDGET`) whose widget was deleted;
- views of a deactivated object;
- the initial "All ..." view of each object, even if someone edited it later.

The ones that are team views still appear in `list_view_contracts`, with status `NONE`, and can be edited without a contract.

The tasks take the default status of the workspace, so the step also works where the `TODO` option was replaced. They do not start workflows or webhooks.

If one task cannot be created, the step fails for that workspace and writes nothing there: no contracts, no tasks, no marker. The next `upgrade` tries again.

`down()` of `AddViewContractFastInstanceCommand` sends the tasks the step created to the trash (`deletedAt`), whatever their state, then deletes the markers, and drops the table. The step can then run again and still leave one task per view. Each marker keeps the ids of its tasks, so tasks written by people or by a contract save are not touched.

## Frescura y archivado

Delivery 3. It replaces three things said above: the status no longer waits for a save, the task is no longer recognised by its body, and `lastDataChangeAt` is filled in.

**Daily check.** `ViewContractFreshnessCronJob` runs once a day (04:00 UTC) on every active workspace and reviews each contract that is not `ARCHIVED`. `cron:register:all` registers it, so run that command after deploying. If one workspace fails, the others go on, and the log carries only its id and the type of the error.

| Status | When |
| --- | --- |
| `INCOMPLETE` | An event has no active trigger, the `responsible` of the contract no longer exists, or the contract was never declared (upgrade backfill) |
| `STALE` | Nothing is missing, and the data has not changed for more than `expectedFreshnessDays` |
| `VALID` | Neither of the above |
| `ARCHIVED` | See below. The check does not look at it again |

**Freshness is that of the whole object.** `lastDataChangeAt` is the latest creation, edit or deletion of any record of the view's object. The filters of the view are not evaluated, so a view of won deals counts as fresh when any deal changes. An object without records is never `STALE`. For a view of tasks, tasks created by the system do not count.

Saving a contract gives `VALID` or `INCOMPLETE`, as before. `STALE` only comes from the daily check.

**Missing responsible.** The check looks for the agent, skill or workflow named in the `responsible` of the contract, by id or by name, so a deletion or a rename is noticed. Every workflow counts: one that is private to another member still exists. `INTEGRATION` is accepted as declared. The task names a missing agent or skill, but not a workflow: it can have been private, and people without `VIEWS` read tasks. It closes on the first check that finds the responsible again. Saving does not change: an unchanged workflow name is accepted without looking it up, so it can give `VALID` until the next check.

**One task per contract.** The contract keeps the id of its task (`taskId`).

- While the contract needs attention, the open task is updated in place. Its title and body are rewritten only when there is something new to say, and then what the owner wrote in the body is lost. The assignee changes only when the owner of the contract does.
- When the contract becomes `VALID`, or is saved as `VALID`, the open task is marked done with a last line that says why.
- A task is open while it is not deleted and its status is not final. Select options carry no "final" mark, so the order decides: `DONE` and every option placed after it are final. If the workspace removed `DONE`, only its last option is. The first final status is the one used to close a task. Keep statuses that still need work before `DONE`.
- A task the owner finished or deleted is not reopened. A new one is created when the contract next changes to `INCOMPLETE`, `STALE` or `ARCHIVED`, or when the options of a select change.
- If the owner is no longer a member, the task has no assignee.

**Select options.** When an option of a `SELECT` or `MULTI_SELECT` field is removed or its value renamed, the task of each team view that uses the field names the field and the options. It counts as used in a filter, the group by, the kanban field, or the fields of the contract. This covers GraphQL, REST, the AI tools and app syncs. The status does not change, and if writing the task fails the field still changes and the failure is logged. A new label alone gives no warning.

**Archiving.** The check archives:

- a contract that has been `INCOMPLETE` for more than `VIEW_CONTRACT_ARCHIVE_AFTER_DAYS` days (default 14, `0` disables it), counted in UTC days from when it became `INCOMPLETE`. Saving it still `INCOMPLETE` does not restart the count. From three days before, its open task says the date;
- a contract whose `expiresOn` has passed, whatever the variable says. The view is shared until the end of that day (UTC) and the check of the next day withdraws it.

**Expiry warning.** From three days before `expiresOn`, whatever the variable says, the daily check writes the date in the task of the contract, and creates that task if there is none open. It says it once per date: a task the owner finishes is not created again. Saving the contract with a later date, or none, closes the task, and going back to the first date gives a new warning, also if the owner had finished the first one. Saving it with the same date leaves the task open. A contract saved with less than three days left gets the task in the next daily check, so one that expires the same day gets no warning.

The view becomes `UNLISTED` and is not deleted. Only its creator can see an unlisted view, so the owner of the contract becomes its creator. A standard view that someone gave a contract is archived too.

**Task texts.** The tasks of a contract that is missing something mention archiving only when it is on, that is, when `VIEW_CONTRACT_ARCHIVE_AFTER_DAYS` is greater than `0`. The beta starts with it off (`0`). The texts use the value at the moment they are written: changing the variable does not rewrite an open task until there is something else to say. A view archived because its contract expired still gets a task that says so, with any value.

**Restoring.** The owner publishes the view and sends a contract in the same call: «Restaurar» in «Contratos de vista», or `update_view` with `visibility: "WORKSPACE"` and `contract`. The contract goes back to `VALID` or `INCOMPLETE`. A contract whose `expiresOn` has already passed is refused with `INVALID_VIEW_DATA`, on this and on any other save, so an expired view needs a later date or none, and its task says so. The day of `expiresOn` itself still counts as valid. The AI tools refuse to publish an archived view without a contract. The interface accepts it while `VIEW_CONTRACT_ENFORCED_IN_UI` is `false`: the view is back in the team list, but its contract stays `ARCHIVED`.

**Before deploying.** The contracts written by the 2a backfill are archived 14 days after they became `INCOMPLETE`, that is, 14 days after the 2a deploy unless someone declares them. If this delivery is deployed later than that, the first check archives them at once, without the three days of warning. To avoid it, set `VIEW_CONTRACT_ARCHIVE_AFTER_DAYS` to `0` or a higher number first.

**Upgrade.** The 2.51 step `1795600000001` adds the columns to `core."viewContract"` and links each `INCOMPLETE` contract to its open task, once. Tasks written by a save are found by their body line. Those of the backfill have no body, so they are found by their exact title, with or without «o se archivará», and one whose view was renamed since is not linked. If two views share a name, each contract takes the task assigned to its owner. If a contract had several open tasks, the newest is linked and the others stay open. A linked task is not rewritten, so the notes of its owner stay, until there is something it does not say yet: other events without a trigger, or the archive date. `down()` of `AddViewContractTaskFastInstanceCommand` drops the columns.

## Not in this delivery

- Freshness of the filtered records only.
- Event status and private workflows. The status of an event that names a workflow as `responsible` counts every workflow, also private ones the caller cannot see. So `VALID` or `INCOMPLETE` tells whether an active workflow with that name exists. Closing this needs the save and the daily pass to change together. In the same way, the status of the contract tells whether a `responsible` with that name exists.
