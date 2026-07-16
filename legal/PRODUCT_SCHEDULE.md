# ViewRight Product Schedule

**Schedule version 1.2 · Effective July 17, 2026**
**EULA acceptance version:** `viewright-2026-07-17-v3`
**Product:** ViewRight for Windows and macOS
**Licensor:** Damned Ventures LLC

This Product Schedule forms part of the Right Suite End User License Agreement. Capitalized terms have the meanings in the EULA.

## 1. Product

ViewRight is a local-first desktop document app for opening, viewing, editing, and searching Markdown/MDX, plain text and code-like text, HTML, DOCX, image files, and PDF (read-only). Proprietary Software includes the ViewRight user interface, native shell, document engines and format routing, the PathBroker file-access layer, product assets, and Licensor-created integrations, excluding Third-Party Components identified in the Third-Party Notices.

The application is not sold as a legal, medical, accessibility-certified, or archival/records-management system, and PDF viewing is read-only with no annotation layer. DOCX editing fidelity on complex tables, images, and tracked changes is still being validated; users should verify important documents independently.

## 2. Eligibility: individual and enterprise use

- An individual may use every ViewRight feature at no charge on devices they own or personally control, including for their own independent or freelance work.
- An individual may buy a paid plan for their own use on their own or personally controlled devices.
- Enterprise use — any use by or for an Organization, use an Organization pays for or directs, or use on devices an Organization owns, issues, or manages — requires an Enterprise Order with a Seat for each Worker who uses ViewRight, before that use begins.
- Which basis applies is governed by the Individual use and Enterprise use rules in the EULA.

Unlike a feature-gated product, ViewRight ships every feature in the free app with no trial and no feature gate. The optional paid purchase described in Section 4 is an individual update-access entitlement, not a feature unlock, and does not authorize Enterprise use. Buying a paid plan on an Organization's behalf does not create an Organization license — Enterprise use needs an Enterprise Order that expressly authorizes the deployment, regardless of whether any device has purchased update access.

## 3. Users and devices

**Free scope:** an individual may install on devices they own or personally control. Every feature is available without a license key. There is no separate numeric device cap for free use.

**Individual paid update access:** a purchased plan grants lifetime update access for the number of devices stated in the purchased plan (Section 4). It is for one natural person's own or personally controlled devices and may not be shared among multiple people or used for Enterprise use. An individual who needs update access on more devices, or for more than one person, buys the plan that covers that device count or purchases additional plans.

**Enterprise scope:** the accepted Enterprise Order states the number of Seats, permitted Workers, devices, Affiliates, reassignment, and deployment. An order code, paid receipt/invoice, accepted legal-document record, and any signed order form together prove the purchased permission.

## 4. Editions and pricing

The free app includes every ViewRight feature: Markdown/MDX, plain text/code, HTML, and DOCX editing; image editing (crop, rotate, text overlay, export); and read-only PDF viewing. There is no trial period and no feature gate — free use does not expire.

The paid purchase is **lifetime update access**: a one-time payment that entitles the purchased devices to every future ViewRight version Licensor makes generally available, for as long as ViewRight remains a supported product (see Section 5). It does not add features the free app lacks.

As of this schedule's effective date, the public reference pricing is:

| Plan | Standard | Founders | Devices |
|---|---|---|---|
| Personal | US$39 one-time | US$29 | 3 |
| Household | US$59 one-time | US$39 | 5 |

The exact price, currency, taxes, edition, and refund terms shown at checkout control that order. Enterprise (per-Seat) pricing requires an Enterprise Order and is not created by purchasing a consumer plan without written authorization.

No subscription or automatic renewal is included in the current ViewRight desktop offer.

## 5. License duration and updates

Free permission continues while you remain eligible and comply with the EULA; the free app keeps working indefinitely without a license key even if Licensor stops development. A paid lifetime-update-access purchase is a one-time payment for the accepted device count and remains subject to the EULA, refund/revocation rules, and entitlement validation.

"Lifetime updates" means updates Licensor makes generally available during the **Product Lifetime**. Product Lifetime means the period during which Damned Ventures LLC continues to develop and distribute ViewRight as a supported product. It does not mean the purchaser's lifetime, guarantee a minimum support period, require creation of future features, or require continued operation of a third-party service. The same definition must appear wherever "lifetime updates" is marketed.

Signed security and compatibility patches remain available to Free and paid users when published. Packaging, signing, and security do not vary by tier; update-access entitlement is checked only for the paid feature-update lane described in Licensor's public update-routing policy.

## 6. Local data and storage

ViewRight opens only files a user explicitly selects, drags in, or is granted through the operating system's file association or "Open with" flow — the PathBroker layer issues an opaque per-file access token to the renderer rather than exposing raw filesystem paths or broad disk access. Documents you open are read from and, for edits, written back to your own device; ViewRight does not upload document content to Damned Ventures LLC.

Recent/pinned file lists, per-document view state (scroll position, zoom, panel layout), session-restored tabs, settings, and an optional local diagnostic log are stored on the device in a local SQLite database and/or local browser storage. Users are responsible for device access, backups, retention, and content entered into other applications.

## 7. Network features

ViewRight has no background processes and no remote telemetry. Outbound network activity is explicit and user-driven:

- signed application update checks and manual "check for updates" against Licensor's release and update-status endpoints, using product, version, platform, and ordinary connection metadata;
- paid license activation and update-access entitlement checks using app key/version, license key, and ordinary connection metadata, when a purchased license key is entered;
- online checkout, receipts, refunds, and support administration, handled by Licensor's checkout provider; and
- content the user deliberately points ViewRight at over the network — an "Open URL" preview, an external link followed from an opened document, or a remote resource (image, script, style, or font) referenced by Markdown/HTML/interactive-HTML content the user opened.

Opening, editing, and saving a user's own local files does not require a network connection. ViewRight does not use advertising trackers, cross-site analytics, or a background telemetry uploader.

## 8. AI and automated processing

ViewRight does not include AI-assisted transcription, generation, or cloud AI polish features. Markdown/DOCX rendering, syntax highlighting, math, and diagram rendering (Shiki, KaTeX, Mermaid) run entirely as deterministic local rendering, not generative AI. If a future release adds an AI-assisted feature, it requires a Privacy Notice update and, where it sends content to a third-party provider, the same third-party-provider disclosure model used elsewhere in the Right Suite.

## 9. Commands and high-impact use

ViewRight can paste text, write files a user has granted access to, and — for Interactive HTML content the user opens — run scripts inside a sandboxed, non-privileged preview frame. Users must supervise edits and review material output before relying on it, particularly for DOCX documents where rendering fidelity on complex layouts is still being validated. ViewRight must not be the sole control for a high-impact or safety-critical use described in the AUP.

## 10. Support and refunds

Support is provided on a reasonable-efforts basis at hello@viewright.cc unless a Commercial Order states a different service level. No response or resolution time is guaranteed by the public one-time purchase.

Refunds for a paid ViewRight plan follow the published Refund Policy at https://viewright.cc/refund/. Mandatory consumer rights continue to apply. A refund revokes the affected paid device's update-access entitlement; it does not affect continued free use of the app, and it does not create Enterprise permission for an Organization.

## 11. Public documents and contact

- Terms: <https://viewright.cc/terms/>
- Privacy Notice: <https://viewright.cc/privacy/>
- Refund Policy: <https://viewright.cc/refund/>
- EULA: <https://viewright.cc/legal/eula/>
- Ownership Notice: <https://viewright.cc/legal/license/>
- Acceptable Use: <https://viewright.cc/legal/acceptable-use/>
- Product Schedule: <https://viewright.cc/legal/product-schedule/>
- Third-Party Notices: <https://viewright.cc/legal/third-party/>
- Pricing: <https://viewright.cc/pricing/>

Support and privacy requests: hello@viewright.cc
Legal requests: legal@damnedventures.com
Damned Ventures LLC, 169 Madison Ave, New York, NY 10016, United States
+1 337-602-9228
