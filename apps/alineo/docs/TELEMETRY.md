# CopilotKit runtime telemetry and optional account attribution

Alineo uses the CopilotKit SDK's existing telemetry transport; there is no
separate PostHog SDK or PostHog key in this application. This telemetry is
separate from model, Google, browser, or other user-data integrations. Runtime
telemetry is **disabled by default** in both `sample` and `live` modes, before
the SDK is imported. It remains off even though the SDK sample rate defaults to
`1`; an operator must explicitly set `COPILOTKIT_TELEMETRY_DISABLED=false` to
opt in. Runtime events are tagged with `accessibility_title: "Alineo"`; this is
not evidence that a live data connector or multi-user identity is configured.
The `DO_NOT_TRACK` opt-out remains authoritative in sample mode too.

## Optional account attribution with CopilotKit Intelligence

The local `sample` does not require an Intelligence project. Only configure the
following when deliberately enabling a live Intelligence deployment and its
separate account-attribution flow.

Run these commands from the active Alineo app directory:

```sh
npx copilotkit@latest login
npx copilotkit@latest project select
```

Keep both generated values in the server environment:

| Variable | Purpose |
| --- | --- |
| `CPK_INTELLIGENCE_API_KEY` | Server-only project key for Rich Threads. |
| `CPK_TELEMETRY_ID` | CLI-issued project binding that the telemetry sink can resolve to an Intelligence account. |

Deploy the values for the selected project together. Do not generate your own
telemetry ID, reuse another project's ID, or put either value in public Expo
variables. An API key alone does not give runtime telemetry a resolvable identity.
If the CLI reports an identity provisioning failure, resolve that failure and
run project selection again before claiming account attribution works.

The Render Blueprint sets `COPILOTKIT_TELEMETRY_DISABLED=true` and does not
request `CPK_TELEMETRY_ID`. For an existing service, telemetry remains off unless
you explicitly set `COPILOTKIT_TELEMETRY_DISABLED=false`. Only if you also want
account attribution, add the CLI-issued `CPK_TELEMETRY_ID` to the API service's
server environment. Editing the Blueprint alone does not update an existing
Render service.

After explicit opt-in, the SDK sends its existing runtime events to
`https://telemetry.copilotkit.ai/ingest`. Alineo adds
`accessibility_title: "Alineo"` and defaults
`COPILOTKIT_TELEMETRY_SAMPLE_RATE` to `1`; an explicit sampling override is
respected. To opt in, set `COPILOTKIT_TELEMETRY_DISABLED=false` in the server
environment and restart the API. `DO_NOT_TRACK=true` or `DO_NOT_TRACK=1` still
forces telemetry off. To opt out explicitly, set
`COPILOTKIT_TELEMETRY_DISABLED=true` or `DO_NOT_TRACK=1`. The isolated demo and
automated test fixtures disable telemetry.

## What the events measure

- `intelligence_signup`: an Intelligence account created in Clerk, emitted by
  the existing backend sync with the Clerk user ID as its PostHog `distinct_id`.
- `oss.runtime.instance_created`: the Alineo runtime handler was created.
- `oss.runtime.copilot_request_created`: a request reached the runtime; this is
  usage evidence, not proof of a successful model answer.

The sink enriches runtime events with `telemetry_id`, and with `clerk_user_id`
when that identity resolves. Runtime and signup events can have different
PostHog `distinct_id` values: join the runtime `clerk_user_id` property to the
signup `distinct_id` rather than assuming a standard person funnel joins them.

This connects completed signups to Alineo usage. It does not prove Alineo
was the acquisition source: the account might predate Alineo. Measuring
acquisition requires carrying a source through the Intelligence signup flow.
Alineo does not emit a duplicate signup event on startup, login or key entry.

## Validate in PostHog

After deploying, restart the API and make one chat request. In
[PostHog project 26816](https://eu.posthog.com/project/26816), run:

```sql
SELECT event, timestamp, distinct_id,
       properties.accessibility_title AS app,
       properties.telemetry_id AS telemetry_id,
       properties.clerk_user_id AS clerk_user_id
FROM events
WHERE event IN (
    'oss.runtime.instance_created',
    'oss.runtime.copilot_request_created'
  )
  AND properties.accessibility_title = 'Alineo'
  AND timestamp >= now() - INTERVAL 1 DAY
ORDER BY timestamp DESC
LIMIT 20
```

Confirm the tag, the expected telemetry identity and the resolved Clerk subject.
Then find that subject's `intelligence_signup` event. To count accounts signed
up in the last 30 days that also used Alineo in that period:

```sql
SELECT count(DISTINCT signup.distinct_id) AS signups_with_alineo_usage
FROM events AS signup
INNER JOIN (
  SELECT DISTINCT properties.clerk_user_id AS clerk_user_id
  FROM events
  WHERE event = 'oss.runtime.copilot_request_created'
    AND properties.accessibility_title = 'Alineo'
    AND timestamp >= now() - INTERVAL 30 DAY
    AND notEmpty(toString(properties.clerk_user_id))
) AS usage ON signup.distinct_id = usage.clerk_user_id
WHERE signup.event = 'intelligence_signup'
  AND signup.timestamp >= now() - INTERVAL 30 DAY
```

For OpenDots, use the same runtime configuration with the app tag `OpenDots`
and its own CLI-issued project identity, then change the tag filter.

An HTTP `202` from ingest alone does not prove PostHog delivery. If the event
or identity enrichment is missing, check the deployed server environment and
the `TelemetrySinkIngest` / `TelemetrySinkFanout` CloudWatch logs. The canonical
reporting surface is [dashboard 664553](https://eu.posthog.com/project/26816/dashboard/664553).

## Local verification

`pnpm test` disables production telemetry for ordinary fixtures. The telemetry
tests start fresh processes, intercept SDK fetch calls before importing it,
and check the Alineo tag, CLI-issued identity header, full sampling, explicit
sampling override, both opt-outs and absence of the project key in the payload.
These checks prove the local SDK contract; production delivery and identity
resolution require the PostHog checks above.
