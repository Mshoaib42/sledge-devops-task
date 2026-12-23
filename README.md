# sledge-devops-task

Small Express API on AWS (Lambda behind an API Gateway HTTP API), with the infrastructure in Terraform.

- `app/` Express app and tests
- `terraform/` infrastructure, `plan.txt` is the committed plan output
- `.github/workflows/ci.yml` tests, dependency scan, secret scan and Terraform plan, then deploy

## API

- `GET /health`
- `GET /files/{name}/download-url` returns a presigned S3 GET URL (needs `x-api-key`)
- `POST /files/{name}/upload-url` with `{"contentType": "image/png"}` returns a presigned S3 PUT URL (needs `x-api-key`)

The API key lives in Secrets Manager as `{"apiKey": "..."}` and is read by the app at runtime.

## Tests

```
cd app
npm ci
npm test
npm audit --audit-level=low
```

## Reproduce the plan

No AWS account is needed. `offline_plan = true` makes the provider skip its account lookups, so the dummy keys are never used. `111122223333` is the example account ID from the AWS docs.

```
cd terraform
unset AWS_PROFILE
export AWS_ACCESS_KEY_ID=placeholder AWS_SECRET_ACCESS_KEY=placeholder
terraform init
terraform plan -var-file=placeholder.tfvars -out=tfplan
terraform show -no-color tfplan > plan.txt
```

CI runs the same plan and fails if `plan.txt` is out of date.

## Deploying for real

1. `terraform apply` with your own `account_id` and `github_repository`, without `offline_plan`.
2. `aws secretsmanager put-secret-value --secret-id files-api/api-key --secret-string '{"apiKey":"..."}'`
3. Add repository variables `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION` and `API_URL` from the Terraform outputs.
4. Push to `main`. The deploy job ships the code, moves the `live` alias, checks `/health` and rolls back if it fails. Without `AWS_DEPLOY_ROLE_ARN` it only builds the package.
