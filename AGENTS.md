<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Centralize checkout discount allocation, role escalation checks and offer action validation in browser-safe rule modules so server handlers and regression tests share the same rules.
- Shop credit is reserved and settled transactionally by database functions; only the authenticated buyer's authorized checkout invokes privileged functions, never browser-writable balances.
- Public Spotlight uses public-access queries and creator-balanced shuffling, never private entitlement reads, to preserve hidden-account privacy.
