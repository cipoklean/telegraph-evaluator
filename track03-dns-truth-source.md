DNS Truth Source -- Telegraph Hackathon Season II, Track 03 Evaluators
Intent:       DNS_RECORD_LOOKUP_GENERAL (deterministic)
Contribution: truth source (evaluation material)
Source:       doh.pub (DNSPod public DNS-over-HTTPS), no-key, public HTTPS
Status:       eligible (pool snapshot published 2026-11-12; admitted 2026-11-11)
Case ID:      bf603817faadce0a85cabaf73aa0238b2b89e55bfc6711b3243ed07e99de90cc
Row hash:     a48d180e32eb160fc0d35d0dd9c87566ff66319238c16991232253499c5b372c

Second truth source, same intent:
Source:       Google Public DNS DoH JSON API (dns.google/resolve), no-key
Status:       eligible, attested; in the active pool snapshot
Coverage:     all ten record types (A AAAA CNAME MX NS TXT SOA CAA SRV PTR)
Row hash:     31cb44ba477326d0f6be0b6504045c760344f746041f0e9aa867006ade93bb55
Case ID:      35e8225b4e8a28a58f74e24c2b49a0d24a4a7e185f0648a45ff783a069e2f1b8

The doh.pub row covers seven types; the Google row covers all ten, so the
pool now has credible new coverage for this intent from this wallet.
Wallet:       0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655
Date:         2026-11-11

Pool status as of 2026-11-16: snapshot 80fac4e8 (published 2026-11-14, in
force since epoch 2091) holds 300 eligible rows from 6 submitters; both rows
above are `eligible` in it. DNS_RECORD_LOOKUP_GENERAL is live — class
deterministic, canonical, 25 miners — and a paid request through it
({name: "example.com", record_type: "A"}) settled on 2026-11-16 at epoch 2105
(tx 0x4b9fe61f8ff5c33eb2a2f1292b35673862135cf8beaf005b129bd3968a23bac6).

Third truth source, same intent:
Source:       Cloudflare 1.1.1.1 DoH JSON API (cloudflare-dns.com/dns-query),
              no-key, Accept: application/dns-json
Status:       eligible since 2026-11-18 21:49 UTC
Coverage:     all ten record types
Row hash:     c226e6b2fb621b3a8e5187e92fdb13f1a934f1f24b77c109d719fd5f7a79b96e
Case ID:      803f49a8e0223ea092db464b8b95c58f5bf25483d3b9fb3a8feae7f149bb2d9b
Note:         the first upload was rejected `source_unparseable` — an
              `accepted_fields` block under a param breaks the pool parser.
              Same source without it was admitted (truth-cloudflare-doh.v2.yaml).

A minimal miner YAML describing a free, keyless DNS resolver. has_record is
true when the Answer array is present and non-empty. Two comparator
registrations sit pending on the DNS_RECORD_LOOKUP family prefix (#106, #150 —
other participants' modules, not this wallet's; #72 and #340 were
deregistered). The family is judgment-class, so comparators
on it stay pending and the deterministic child intent is scored against the
reference value the pool derives from truth sources. Truth sources and
comparators are separate contributions. The module from this repo was
originally registered as #340 on that family and deregistered on 2026-11-14;
the same WASM was then registered as #432 on the deterministic CRYPTO_PRICE
prefix, where it passed the correctness gate, held the canonical slot briefly,
and now sits superseded as a fallback (see README.md for the transaction
hashes, the endpoint, and the replacement chain). The #340 registration tx is
0x9f3b96eb1628d578b4558e1c2343f17260c765fbfdaca59e07572b01f0a9a16d
(2026-11-11 23:58 UTC).

Rejected uploads (all `source_unparseable`, each fixed within minutes):
- 2026-11-11 21:58  f08a06bc8afb529cf280f15e9bd56ebdf29632ec2ca197f18fd884b3415f3edf  first-ever attempt
- 2026-11-14 13:00  2c16a9409bf511ede237996ea312e7e5ac411740e33ffb50bd18b0b35fb5c7ba  Google v1 with accepted_fields
- 2026-11-18 19:47  e398624bc9d8c318738b546b66a4cffe62c4361f29c4250c0df28a48e7f65b34  Cloudflare v1 with accepted_fields

Row statuses above verified live 2026-12-02 via the node's submissions index
(/api/evalpool/submissions/mine?submitter=0x51b0228bd9B8BF78CEDB11Cb485BA9F80cCf4655
returns exactly 6 rows, all in this family: 3 eligible, 3 rejected).
