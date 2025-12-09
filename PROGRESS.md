# Fledge Base Progress Log (assistant notes)

## Current State
- Live base: `http://104.236.222.102` with Continuebee/BDO/Sanora working (secp256k1 + keccak Sessionless).
- Admin console (`index.html`/`script.js`) generates keys, mints/logs in, stores profile/store in BDO, creates/list products via Sanora, seeds starter products (BizBuz, LinkityLink, nineandfour), fetches Prof profile (read-only), and shows a log. Added product filters (storeId/search/visibility) and visibility toggles (global/store/private) with copy ID and store/product metadata in lists. Products are now editable: each item has an Edit action that populates the form, with update/cancel flow, and preserves storeId for mini-store/global products.
- Storefront (`store.html`) shows a public view; accepts `?code=<emojicode>` (via BDO /emoji) or `?storeId=` to filter global products; otherwise shows all public products.
- Mini-store UX: added Visit/Copy link buttons that enable only after a store/products exist; store links point to `store.html?storeId=<referralCode|uuid>`. Clipboard helper improved. Sanora payloads now normalized (keyed objects/arrays) in both console and storefront so global/store products render correctly; store-only and global visibility respected, private hidden.
- Styling refreshed (glassy dark theme). Console buttons include copy UUID/emojicode, referral link copy, seed products, identity download/upload/restore.
- Addie test panel working: can create Addie user and attach Stripe test processor (backend now using Connect-enabled test keys). Nineum issuing not exposed (base has no galactic).
- Repo pushed: https://github.com/theJewelerZ/FledgeBase (main).

## Next Steps (planned)
- Add public BDO fetch to populate store metadata in `store.html` properly (use emojicode/shortcode or public store endpoint) and filter store products by `storeId`.
- Optional: Add Addie checkout/intent flow; consider gating panel if needed.
- Add an environment switcher to console for different base URLs.
- Ensure BDO write retry queue covers profile/store updates (already applied).

## Operational Notes
- If editing, log a short entry here before significant code changes to track intent.
- Use current crypto: secp256k1 ECDSA + keccak256 (matches sessionless-node on services).
- Services: Continuebee 2999, BDO 3003, Sanora 7243, Prof 3012 (Prof may be offline; handle failures).
