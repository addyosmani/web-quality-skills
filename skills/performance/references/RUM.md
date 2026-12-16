# First-party real-user monitoring

Read this only when the user wants to add, review, or improve production RUM.

## Before changing the site

Telemetry changes affect production data collection and privacy. Reuse an existing analytics or RUM pipeline when possible. If adding a new endpoint, vendor, cookie, or consent behavior was not requested, propose the change and get authorization before implementing it.

Prefer the `web-vitals` library over hand-written `PerformanceObserver` code. It follows the metric lifecycle and browser edge cases used by Google's tooling. Switch to the attribution build only when the extra diagnostic context will be reviewed and deliberately allowlisted.

## Minimal collection pattern

Use the app's route name and collection policy. Here, `APP_ROUTE_NAME` identifies the initial page and `rumAllowed()` returns true only when the app permits collection. Replace these hooks with your own. Skip unknown routes and wait for an affirmative decision before registering observers.

```javascript
import {onCLS, onINP, onLCP} from 'web-vitals';

// Capture the document's route before any client-side navigation.
const routes = new Map([
  ['catalog', '/products'],
  ['product', '/products/:id']
]);
const route = routes.get(window.APP_ROUTE_NAME);

function sendToRum({name, value, rating, navigationType}) {
  // The app may have withdrawn permission since registration.
  if (window.rumAllowed?.() !== true) return;

  const body = JSON.stringify({
    name,
    value,
    rating,
    navigationType,
    route,
    release: window.APP_RELEASE // Public build label only.
  });

  fetch('/rum', {
    method: 'POST',
    body,
    keepalive: true,
    referrerPolicy: 'no-referrer',
    credentials: 'omit',
    redirect: 'error'
  }).catch(() => {}); // A failed report should not interrupt the page.
}

if (route && window.rumAllowed?.() === true) {
  onCLS(sendToRum);
  onINP(sendToRum);
  onLCP(sendToRum);
}
```

Even with a fixed payload, a same-origin `Referer` can include the page path and query. Use [fetch with keepalive](https://developer.mozilla.org/en-US/docs/Web/API/RequestInit#keepalive) to control the referrer and credentials for this request. The example assumes an endpoint that accepts reports without cookies. For client-side routing, keep the template tied to the measured navigation or omit route attribution.

Adapt the payload to the existing backend. Do not include query strings, user-entered text, full DOM fragments, or other personal data. The `web-vitals/attribution` build can add element or script details; review them and send only explicit, low-cardinality fields that fit the site's privacy model.

## Collection rules

* Record a stable release or experiment identifier so regressions can be attributed to a change.
* Group by route template rather than creating a high-cardinality bucket for every URL.
* Retain device/form factor, navigation type, and coarse connection context when the privacy model allows it.
* Sample deliberately and record the sampling rate. Do not compare cohorts collected with different sampling rules as if they were equal.
* Let the library report final metric values. `reportAllChanges` is useful for local debugging but usually creates noisy production telemetry.
* Handle consent and regional privacy requirements through the site's existing policy.

## Aggregation and reporting

For each route or product journey, report:

* p75 for LCP, INP, and CLS
* percentage of visits in good, needs-improvement, and poor buckets
* sample count and time window
* important segments such as form factor, release, and navigation type

Do not use an average as the pass/fail signal. Assess each Core Web Vital at p75; all three p75 values must meet their good thresholds for the route or origin to pass the combined assessment.

CrUX and first-party RUM can disagree because they cover different users, browsers, routes, sampling rules, and time windows. Document those differences before treating either source as wrong.

## Sources

* [web-vitals library](https://github.com/GoogleChrome/web-vitals)
* [Best practices for measuring Web Vitals in the field](https://web.dev/articles/vitals-field-measurement-best-practices)
* [Find slow interactions in the field](https://web.dev/articles/find-slow-interactions-in-the-field)
