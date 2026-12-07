# Telegraph Hackathon Season II — Manual Evaluator (`EVAL`) Submission Verification

**Prepared:** 2026-12-07 07:48 UTC  
**Track:** Track 03 — Evaluators (`EVAL` material + historical `WASM` comparator)  
**Reason for manual verification:** Private key for burner wallet `0x2D9aF161Cff99b4F4456C925360B604949f5E188` (created during an early Oct 29 / Nov 22 agent session) is no longer available to produce an EIP-191 signature for `POST /hackathon/signed/eval-submissions`. All 51 eligible rows remain live on the validator node and ownership is publicly attested on GitHub.

---

## 1. Submitter & Account Details

| Field | Value |
|---|---|
| **Contact Name** | Cipoklean |
| **Contact Email** | `aghaziedavid@gmail.com` |
| **Discord Username** | `cipoklean` |
| **GitHub Handle** | `cipoklean` |
| **Evaluator Repository** | https://github.com/cipoklean/telegraph-evaluator |
| **Apps Repository (already submitted)** | https://github.com/cipoklean/telegraph-purse |
| **Burner Wallet (manual `EVAL` claim)** | `0x2D9aF161Cff99b4F4456C925360B604949f5E188` |
| **Main Wallet (Anjoman wallet-login account; holds 95 API-filed `EVAL` rows)** | `0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655` |
| **Anjoman Email-Login Account (holds Apps entry + Reg #6352)** | `0x23f248e13975cFf9cf7DF7fa748Ab2f1212e887A` |
| **Preferred Credit Account** | `0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655` (or `0x23f248e13975cFf9cf7DF7fa748Ab2f1212e887A` — same team `cipoklean`) |
| **Season II Missions** | `personal-agent`, `web3-defi`, `asset-management` |
| **Related Bounty Threads** | `#168`, `#197`, `#143`, `#109` |

---

## 2. Public Ownership Proof & Live Node Verification

1. **Public GitHub attestation by `@cipoklean` on `telegraphprotocol/bounties#168` (2026-11-01):**
   - `/claim`: https://github.com/telegraphprotocol/bounties/issues/168#issuecomment-6562287649
   - `/submit 0x2D9aF161Cff99b4F4456C925360B604949f5E188`: https://github.com/telegraphprotocol/bounties/issues/168#issuecomment-6562331267
   - Bot confirmation: https://github.com/telegraphprotocol/bounties/issues/168#issuecomment-6562333659
2. **Live validator readback (reproduces all 54 rows below):**
   ```bash
   curl -s "https://devnode.telegraphprotocol.com/api/evalpool/submissions/mine?submitter=0x2D9aF161Cff99b4F4456C925360B604949f5E188&limit=500"
   ```

---

## 3. Summary by Intent Family (`0x2D9aF161Cff99b4F4456C925360B604949f5E188`)

Total: **54 rows across 11 intent families** — **51 `eligible`**, **3 `superseded`** (`duplicate_case`), **0 rejected**.

| Intent ID | Total | Eligible | Superseded |
|---|---:|---:|---:|
| `CRYPTO_PRICE_USD` | 2 | 2 | 0 |
| `FX_NOW_CAD` | 2 | 1 | 1 |
| `FX_NOW_EUR` | 2 | 1 | 1 |
| `FX_NOW_SEK` | 2 | 1 | 1 |
| `GAS_PRICE_GENERAL` | 1 | 1 | 0 |
| `IP_GEOLOCATION_GENERAL` | 1 | 1 | 0 |
| `QUESTION_ANSWERING_GENERAL` | 40 | 40 | 0 |
| `STOCK_PRICE_US_EQUITY` | 1 | 1 | 0 |
| `TVL_LOOKUP_GENERAL` | 1 | 1 | 0 |
| `WEATHER_CHECK_TEMPERATURE` | 1 | 1 | 0 |
| `WEATHER_FORECAST_GENERAL` | 1 | 1 | 0 |
| **TOTAL** | **54** | **51** | **3** |

---

## 4. Complete List of All 51 Eligible Rows (`0x2D9aF161Cff99b4F4456C925360B604949f5E188`)

| # | Intent ID | Row Hash (`itemKey`) | Case ID | Provenance | Created (UTC) |
|---:|---|---|---|---|---|
| 1 | `CRYPTO_PRICE_USD` | `9f40b8febfe405bee51efe50f9ac5bf8cd09dab5aa42a10ade9cbace25933bff` | `fc93dc306c6e54058e86613a0ef898d619e6ea1a4fcd630b50914374b609e9ce` | `unverified` | 2026-10-29 11:58:03 |
| 2 | `CRYPTO_PRICE_USD` | `36dcf29b90efc8f56e69d114dfa33829d067391af9a5969b387b92c728309ce6` | `b22dfe95205ff810e90518a0c89eb1b8bc2fd5090dc82a8ba17ef3971e945af3` | `unverified` | 2026-10-29 11:58:03 |
| 3 | `FX_NOW_CAD` | `abb2dc12c807119e137141ebe473e390a44870f648a1e2988b175e39cbd759ad` | `d4a85514a7ecc2d59c339bf71739d51b6d5a044c9e80a2f0e6568414c4aff95a` | `unverified` | 2026-11-22 13:04:22 |
| 4 | `FX_NOW_EUR` | `da378320f71eea02ffe1cbbefe256e709532d4ed29dfc060d4de5eca246b882c` | `a1ef0cec3eb5f2c05c5511a8d3d18905181edbf32f09dd80ae8f807c0b64fa9d` | `unverified` | 2026-11-22 13:04:22 |
| 5 | `FX_NOW_SEK` | `ba676d9d24318c3d6f343a2a4dce6455459cc6b958627eb9e6fda68ec7b7d96a` | `5b3d7ff78a3a87207321dbd151943cd8f757ff5257a9bdf500bda93e6bb1458b` | `unverified` | 2026-11-22 13:04:22 |
| 6 | `GAS_PRICE_GENERAL` | `be58d48d551054c076a38b83284c273ef3057e43da2ffd116f8d659d69f82a63` | `b1cf5f82e9d557445d1b61edcff9bc0d6cf3086f6f75c7c1d4601288386a86d0` | `unverified` | 2026-11-22 12:59:07 |
| 7 | `IP_GEOLOCATION_GENERAL` | `89522d9461229a37708b5febc752f448cd4bfe1439d672dbe29e4c3425afb8f6` | `7c86b7f2715ce7d5bdec300aef1004838f3b1c25c5f13e2f96527393a4c6e4ac` | `unverified` | 2026-11-22 13:04:21 |
| 8 | `QUESTION_ANSWERING_GENERAL` | `8bad78ae73e3fa703e4ce180520876c70fcd23b6a03bcfaffe319ef16d70cfea` | `860131c980e22f24b25307a2a1d1336923eefcd4d32e6a050500235371dec00a` | `attested` | 2026-10-29 12:00:55 |
| 9 | `QUESTION_ANSWERING_GENERAL` | `4c04fc00a59e86d1ae3ae48a26100f4f3885fbd3f61af86bf41f4187bf882abd` | `da0e93c195847f08953bf24e20e05252d765f7c86ee46f86e9de59fdd358d969` | `attested` | 2026-10-29 12:00:55 |
| 10 | `QUESTION_ANSWERING_GENERAL` | `1948d70ce42dc6c7ddebb74e9662b973fa43dd8566c3813accb13c2fe6519b73` | `ff814b86e860fd0baca5a2182d022a4b2e8ffe95355e45c321ff8f747985e50d` | `attested` | 2026-10-29 12:00:55 |
| 11 | `QUESTION_ANSWERING_GENERAL` | `f71e49df9ca9e30bb7be6b09b6ecb1b2a588283a54eab65650638b9e2bc713fe` | `977d954060b82c87c98e301a6389b61ce4f1da5aa80f66660a85ec14d11cdb2e` | `attested` | 2026-10-29 12:00:55 |
| 12 | `QUESTION_ANSWERING_GENERAL` | `62a3906bc5a9fdd6712a573fde1d3fc96e02ec6a0370b50db163fb7568d18c5e` | `c473cec9560ba2de68a5a072709b0ab08106632e357b55d98cfe9257ec1d77a5` | `attested` | 2026-10-29 12:00:55 |
| 13 | `QUESTION_ANSWERING_GENERAL` | `c2eaa627b68bc6ba5a38a2e1591ef7db4f5408cc8918c630281f3057cf018c16` | `ecaf2941fe8d3aafedd73dde4e80c3ceb6f696a83c16fff1fa1da26ab1e4017f` | `attested` | 2026-10-29 12:00:55 |
| 14 | `QUESTION_ANSWERING_GENERAL` | `34a6dddd10be761e3c338d78719af2dd095772520f6f2bec34c34ec1b2a58534` | `d99b281b404795f10cbd57be47e008db84e1a56bdc95b579c23dbeb083279418` | `attested` | 2026-10-29 12:00:55 |
| 15 | `QUESTION_ANSWERING_GENERAL` | `98fcb2413bed74f589b873e993b48c02bacc22e4e8b7f3902ac2b3bd2545a521` | `e1389151dc00962e438c6153596d0af5acabef75968859f48a6a6ba156cd5ad9` | `attested` | 2026-10-29 12:00:55 |
| 16 | `QUESTION_ANSWERING_GENERAL` | `091b0e827651ff9f188805a3963749787e761a803db801610a6db6b4cf2ca2e5` | `7aeb3af8aa3391acc7525b9ff700699f7154e676b0968a5c8ea6111ecb2dd492` | `attested` | 2026-10-29 12:00:55 |
| 17 | `QUESTION_ANSWERING_GENERAL` | `1b7b0626f3e3f3429dc31da3d45c5bd4d87ff6adbeb2d6af29bf2c37285fcc77` | `a29b0a11de14513f78ca302fb42014c3f05fffac42fb0e9ae736b1ef6567ac98` | `attested` | 2026-10-29 12:00:55 |
| 18 | `QUESTION_ANSWERING_GENERAL` | `cf8c286282efe9c9f35c13164bb3424fb2d6dffd260a7bc2651b84bf43186247` | `7ba66e7789ec7e95bf0319187e6cf734ad012e0c52a6d8e47f403e3d09a5f105` | `attested` | 2026-10-29 12:00:55 |
| 19 | `QUESTION_ANSWERING_GENERAL` | `549118388a2d183af83a772316b9ba1a9b88d44d48b3f2944b5ad0ed0648fff5` | `8dbd88bd1ad8066441861b991611787ad25340033625bcf2254b2a8b9db5ad98` | `attested` | 2026-10-29 12:00:55 |
| 20 | `QUESTION_ANSWERING_GENERAL` | `51a5e1d8edcb9af173c28b410103e22314224eb47ade6f758f4fc0bc8b9d6423` | `5a580fa1e74220a79df737a115e8b8645b4c8df5d051455b4860211dddea2587` | `attested` | 2026-10-29 12:00:55 |
| 21 | `QUESTION_ANSWERING_GENERAL` | `d0d77acda719a9bf9b4949f13a2bbaee32e24d65cdf83bfcb5d57fea6eac3410` | `8a6cc7c673c5390be02e84478cb57b6094bcd064da3bc85dacbea636725452a3` | `attested` | 2026-10-29 12:00:55 |
| 22 | `QUESTION_ANSWERING_GENERAL` | `ee711fbb68e4243c26ec0de43f67d5911dfc50f5c3c75f8e2e4bf76171d0305a` | `f11c1bae52e9c7d6626a97f0e2749861f83c795c4ad2e63d6a8f96638ad90967` | `attested` | 2026-10-29 12:00:55 |
| 23 | `QUESTION_ANSWERING_GENERAL` | `4b690747b015705376f3d973c982706a67351e8de5fb504099fe5afd5c3d81a4` | `67d6e962c4a73f833cda29dabdc18741711fd6a65b75e2c3c283d8e334b2da99` | `attested` | 2026-10-29 12:00:55 |
| 24 | `QUESTION_ANSWERING_GENERAL` | `75484f81ec1ef04e4d3a64bc55c72fae17fdb9fed68c194aa2faffdfca7dec16` | `ca7188912e25803eb35dcfd18693c84520695652783245d3b2703101dba22398` | `attested` | 2026-10-29 12:00:55 |
| 25 | `QUESTION_ANSWERING_GENERAL` | `0726ca2a441846ca92f7b4b2f72ef864dcf7a106243281d75e3aad1f741e1529` | `97956e15fef53819b97df89cc1b42448ff1bd99bb5be1b64715f281214cc134c` | `attested` | 2026-10-29 12:00:55 |
| 26 | `QUESTION_ANSWERING_GENERAL` | `687fc849fb81b0a346e7ba747f25656e09385172135a26e4ae0f0149814cb1a7` | `19a8a1ce0bdd9cb068e7d8782fe622e9f82255e497d330b77cc325222b163482` | `attested` | 2026-10-29 12:00:55 |
| 27 | `QUESTION_ANSWERING_GENERAL` | `a20af0036b63eeee834058b843faaa901cfbdf976f8b467469883168e3671967` | `1c9ddb6af654609a823ed143f6a2617d80923cd43d79644a87e4df5b0157139b` | `attested` | 2026-10-29 12:00:55 |
| 28 | `QUESTION_ANSWERING_GENERAL` | `a2a6ecd3cfb1f961206f7dafff200d087b6a3bee6cdb9a1ff7e59a7793d143ae` | `7eec122e9290657cf13a996b1bdc4c3aa7b2170f211899a160ed1f025b64feca` | `attested` | 2026-10-29 12:00:55 |
| 29 | `QUESTION_ANSWERING_GENERAL` | `47803d0a52da8f9aad314060471f70e6acd9ae46b7d993485a7fd87921313d6e` | `e89af9795778a444e04409c30c2556b2b842d5896e45f9be8d36faa7e988688c` | `attested` | 2026-10-29 12:00:55 |
| 30 | `QUESTION_ANSWERING_GENERAL` | `2b25075f9a4a02afcfb371794231a67b28e8f1f66ce3ceed1478383fe9cd2bf0` | `2fbd480f543b311198a7e10a4a137d1ea0b1622a7122b230f7a75258234e0e93` | `attested` | 2026-10-29 12:00:55 |
| 31 | `QUESTION_ANSWERING_GENERAL` | `106915d0cabd4805fa36ff74985f44e19fae8ec879f5e864a4186b370b58c799` | `9583d0d2bf90bfa4923c055587a17fb4dbd4831fd89ac4f143c1a4cd3f414f79` | `attested` | 2026-10-29 12:00:55 |
| 32 | `QUESTION_ANSWERING_GENERAL` | `4b7cd71b04ecac8873264a5c44d6a0d8914d2f0dd816744d657aa80e06e837d9` | `73b016fffa99e5b6d78e3f9ef2371c7d54d1101a1a58be3c54c79c9946c1087d` | `attested` | 2026-10-29 12:00:55 |
| 33 | `QUESTION_ANSWERING_GENERAL` | `bc7549f8313ede960e9a1f2353eed2de30e76b1c9890b62a57607bd0a5fd2bf3` | `004273384506e7e6d3b9a8527628c802f588f735e5b0baa1e8023f33b268c189` | `attested` | 2026-10-29 12:00:55 |
| 34 | `QUESTION_ANSWERING_GENERAL` | `cef1f964f97056935e9944ce5f79a95af46d9cb08973472c4fb391af26ce1600` | `5114436e40e21e14d0292da09a01d2b94444626f7b525d12c70a46d54d42f9d0` | `attested` | 2026-10-29 12:00:55 |
| 35 | `QUESTION_ANSWERING_GENERAL` | `86c2c2800c1e091a100eb9433fdb5f804edfbfe6fc3fbe4fad2af13abd212f8b` | `8043b2cc6459848c700b7c2f00f18dc430ddf5d2e02e826fd9c443e75f90e59e` | `attested` | 2026-10-29 12:00:55 |
| 36 | `QUESTION_ANSWERING_GENERAL` | `af77196caa73230006a2dabb930c0aaa9fb544913b1d7b68d1c7fa33390d1f85` | `1c8b9d31dd9bceb8ff9336f0b59daeb44c005d7212a7ab73c484bdfcce36e545` | `attested` | 2026-10-29 12:00:55 |
| 37 | `QUESTION_ANSWERING_GENERAL` | `91eaab1536656e2197a4f1e90619588023a198a6ae8d4e4309a23d6b683c2b01` | `26a8abc34e0d93fbbaf0e73a8f5df2e2cfc5411ce8812ce6bea5167e6f991540` | `attested` | 2026-10-29 12:00:55 |
| 38 | `QUESTION_ANSWERING_GENERAL` | `2a8000c24e6ded4c4681cc1a90feb55f59d2d5985fc672012553b36b7ccafa1d` | `cddb28b8351c6cfca75d323e9882f8b3f83c9fd4a4db7209e33618a9ecc24453` | `attested` | 2026-10-29 12:00:55 |
| 39 | `QUESTION_ANSWERING_GENERAL` | `21c80141f19db0d737a40447d7bd2c0afab02ad8ed12bc7dc456b50965d73b0b` | `2e3afaf322930a2b86496c0e1b22282001eb5bb36e913126bafe652d384cc66c` | `attested` | 2026-10-29 12:00:55 |
| 40 | `QUESTION_ANSWERING_GENERAL` | `4e029f4ce53d30df400faf7a83b486c7200fff335dbd674fbc53e4a79a57c191` | `1297f295512a3538aaf2d0abad8e21366b1e764fabab2ebafc5453e2821219d8` | `attested` | 2026-10-29 12:00:55 |
| 41 | `QUESTION_ANSWERING_GENERAL` | `bb1d6aada35e10b20756478204967cebfbf0616864c199c456c961ab90fbf611` | `264e1c44a066808a95f4bd384e0c20cdedd2a1fd8bf57ce79af6efa5760963a5` | `attested` | 2026-10-29 12:00:55 |
| 42 | `QUESTION_ANSWERING_GENERAL` | `0207be49b7b1c75d20b3b8727337f12211865d0fee61c273ba1d7a11638b22a1` | `bd2dd83f6d383f85a1963810155bd0d182a9ab21198d3c6944ff9ea27fd48d84` | `attested` | 2026-10-29 12:00:55 |
| 43 | `QUESTION_ANSWERING_GENERAL` | `272ea51968ae418d90d1b720b07914e136cfed617eeef377b2c9c8470f5342d4` | `348d9323839548299df2fce1f796061d86e8f7b6c410dd9d114118badb08976c` | `attested` | 2026-10-29 12:00:55 |
| 44 | `QUESTION_ANSWERING_GENERAL` | `d66173877eb74a00806517f46404658919c44a345150a5da15dcebceee92b2e0` | `2762b6da3b9688b194b7d33177add6fbc5d5bc7816cf83641ff7360b9b94d527` | `attested` | 2026-10-29 12:00:55 |
| 45 | `QUESTION_ANSWERING_GENERAL` | `df42420e08ea857ddeb4034252f698d10c6dec61cf2ff0eff8d28a8b5d2d3f1f` | `8d5ded0e29f8ded63e026dccac32b8557fdfd35b8668aced30cdc790775cc115` | `attested` | 2026-10-29 12:00:55 |
| 46 | `QUESTION_ANSWERING_GENERAL` | `08f12ac5c29b605f09a0f3112ea0f44b82c2ee0273243f367dfcc119c36b2627` | `464ee37d04183a21277d918946fe4041a9c06d9a0e49be783562240d43e49d72` | `attested` | 2026-10-29 12:00:55 |
| 47 | `QUESTION_ANSWERING_GENERAL` | `0b27577e924d7baa508b058308355975515607d54cc4fe4afd0a63432b6714ed` | `9e00d9b1e5df2a5682a0267f1409ff2563519ad6d1cec31d39ea245a3a07dc80` | `attested` | 2026-10-29 12:00:55 |
| 48 | `STOCK_PRICE_US_EQUITY` | `51f8517896a9ddc414d5bbcdb58529dd580f2f8f285d47a49d8b9ecdec488f0f` | `b9302a9b79bb4ce71c7a9a574523df05a048cdac19e799aaf89ce18a53256b63` | `unverified` | 2026-11-22 13:04:21 |
| 49 | `TVL_LOOKUP_GENERAL` | `931b8f0bb16fdce88daa9513f6c152d0fcac1ac6d44029c17df2ff8eea98c3b1` | `5f58c1c67eb5b57f88ba15acae7b8e4ca1a9accd3b57949aa8ae774c29fa7494` | `unverified` | 2026-11-22 12:59:06 |
| 50 | `WEATHER_CHECK_TEMPERATURE` | `5fbf0b186d4e0981b8093126edfc9e84c7e485f20dc06172eb76181d41ca79e2` | `da6142796f60faaf3ab21801f0b9dcaedd3663c85486cbde4dc642fadca79931` | `unverified` | 2026-10-29 11:57:57 |
| 51 | `WEATHER_FORECAST_GENERAL` | `58e85cb638469950e880440f4ca561857ec17100893ffed67fec284b95d13f63` | `cf9b20e3569ffc98bbcb1c1a9fe79c557ad8e3baaa9b56da24fe39a2ff5191c8` | `unverified` | 2026-11-22 12:59:06 |

### Superseded Rows (3 duplicate FX siblings — included for completeness, not claimed as eligible)

| Intent ID | Row Hash | Case ID | Status | Created (UTC) |
|---|---|---|---|---|
| `FX_NOW_CAD` | `b6f185887c21f641492ec16784cf27f27b949639ca31dabf68da1d989e613edb` | `a0647f5f46190f356250f746107e869355d295af9f0aa2d6362acde311bfe4db` | `superseded` | 2026-11-22 13:04:22 |
| `FX_NOW_EUR` | `09d9fbd0b1dbca97cd96ef80afe78ee4b04844bcdceb6b254dbbed2ba6a536d4` | `7dd2689eb157e7c67fc840f0a8a23eeb5dc04ddfe9c86d9950dae5b9efccaa53` | `superseded` | 2026-11-22 13:04:21 |
| `FX_NOW_SEK` | `9e1e80837ebd6f11b4411caf501fdfd68ff61bbf3ba1c28efbeface332e1fb9b` | `36797003c8da09e4015b153e10ed1ffb1029af13735a2d6bddd656a2c0735a13` | `superseded` | 2026-11-22 13:04:22 |

---

## 5. Additional Track 03 Context (For Reviewer Reference Only)

- **Already filed via signed API under `0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655` (no manual action needed):** 95 `EVAL` entries across 9 intent families (`DNS_RECORD_LOOKUP_GENERAL` 3, `VALIDATOR_PERFORMANCE_VERIFY_GENERAL` 12, `GAS_PRICE_GENERAL` 12, `TOKEN_TOTAL_SUPPLY_VERIFY_GENERAL` 12, `TOKEN_HOLDER_COUNT_GENERAL` 12, `WALLET_BALANCE_CHECK_GENERAL` 12, `TVL_LOOKUP_GENERAL` 12, `ONCHAIN_TX_LOOKUP_GENERAL` 12, `LIQUIDITY_DEPTH_VERIFY_GENERAL` 8). Note: the 92 Dec 6 script-built rows carry a provenance disclosure in `telegraph-evaluator/README.md`.
- **Historical `CRYPTO_PRICE` WASM Comparator (`#432`, wallet `0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655`):** Passed the node correctness gate on 2026-11-14 (`1,120/1,120` cases, `0` mismatches, took canonical slot from `#270`). Registered on the prior Diamond (`0x3624EB012B5E998BB57B6bE6C9Cfc9c4bc5eb99b`) via Sepolia tx `0xb580097e49a7e1641ddf58ee15e808bc960290ae7907bf1a152e4fd96023ef92`, WASM keccak256 `0xd5c56b601993a1d8496426ab9174d55294e417f3739019d67f09d00336bc2113` (tag `comparator-v1` in `cipoklean/telegraph-evaluator`). Cannot be filed under `Track: WASM` on the current API because the registry was reissued and comparator WASMs are now retired; already documented in GitHub `/submit` https://github.com/telegraphprotocol/bounties/issues/197#issuecomment-7437141933.
