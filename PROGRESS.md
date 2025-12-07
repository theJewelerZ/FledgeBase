# Fledge Base Progress Log (assistant notes)

## Current State
- Live base: `http://104.236.222.102` with Continuebee/BDO/Sanora working (secp256k1 + keccak Sessionless).
- Admin console (`index.html`/`script.js`) generates keys, mints/logs in, stores profile/store in BDO, creates/list products via Sanora, seeds starter products (BizBuz, LinkityLink, nineandfour), fetches Prof profile (read-only), and shows a log.
- Storefront (`store.html`) shows a public view; accepts `?code=<emojicode>` (via BDO /emoji) or `?storeId=` to filter global products; otherwise shows all public products.
- Styling refreshed (glassy dark theme). Console buttons include copy UUID/emojicode, referral link copy, seed products, etc.
- Addie not integrated yet (planned as gated test panel). Nineum issuing not exposed (base has no galactic).

## Next Steps (planned)
- Add public BDO fetch to populate store metadata in `store.html` properly (use emojicode/shortcode or public store endpoint) and filter store products by `storeId`.
- Optional: Add Addie test panel (create Addie user, attach Stripe test processor, test checkout) gated behind a toggle.
- Add an environment switcher to console for different base URLs.
- Ensure BDO write retry queue covers profile/store updates (already applied).

## Operational Notes
- If editing, log a short entry here before significant code changes to track intent.
- Use current crypto: secp256k1 ECDSA + keccak256 (matches sessionless-node on services).
- Services: Continuebee 2999, BDO 3003, Sanora 7243, Prof 3012 (Prof may be offline; handle failures).
