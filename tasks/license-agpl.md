# Add AGPL-3.0 license

The repository was made public without a LICENSE file, which left reuse terms undefined while third-party skill marketplaces scrape public repos for listings.

- [x] Add the verbatim AGPL-3.0 text from gnu.org as `LICENSE`
- [x] Declare `"license": "AGPL-3.0-only"` in `package.json`
- [x] Add a License section to `README.md`

## Review

**Decision.** AGPL-3.0-only over MIT or a source-available license. As sole copyright holder the author can still sell, dual-license or relicense later; AGPL keeps the repo OSI open source for portfolio and learning use, while requiring anyone who redistributes or hosts a modified version to publish its source under the same terms. That makes closed resale (e.g. as a paid marketplace skill whose buyer terms forbid copying) a license breach. `-only` rather than `-or-later` keeps future FSF revisions from applying without an explicit decision.

**Trade-off.** Some organisations prohibit AGPL dependencies, reducing reuse of individual pieces such as the model seam. Accepted for a single-user product.

**Follow-up.** Outside contributions should come with a contributor agreement, otherwise contributed code stays AGPL-only and complicates relicensing.

**Testing.** `LICENSE` is the unmodified gnu.org text (661 lines, sha256 `0d96a4ff…abcb0`). `package.json` still parses and `pnpm lint` passes. GitHub only detects a license on the default branch, so its sidebar badge appears after merge.
