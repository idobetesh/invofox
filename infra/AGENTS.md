# Infrastructure

- Run Terraform from `infra/terraform/`. Verify the project, credentials, workspace
  and state location before planning. This checkout may point at live infrastructure.
  Never commit state, saved plans, local variables or provider caches.
- Start with `terraform fmt -check` and `terraform validate`. Inspect a plan before
  requesting approval for changes. Highlight replacements, deletes and unrelated drift.
  Use targeting only for a deliberately isolated operation and review its dependencies.
- GitHub deployment does not apply Terraform. The root `make deploy-all` **does**
  invoke Terraform apply. For approved changes, verify the actual resource state
  after applying and report anything still provisioning.
- Check Firestore index readiness before deploying dependent queries. The marker
  TTL is defined in `terraform/discarded_messages.tf`. Review the root infrastructure
  and Firestore topic guides for rollout and retention behavior.
