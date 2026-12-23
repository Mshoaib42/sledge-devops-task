output "api_url" {
  value = aws_apigatewayv2_api.http.api_endpoint
}

output "bucket" {
  value = aws_s3_bucket.files.bucket
}

output "api_key_secret" {
  value = aws_secretsmanager_secret.api_key.name
}

output "deploy_role_arn" {
  value = aws_iam_role.deploy.arn
}

output "alarm" {
  value = aws_cloudwatch_metric_alarm.api_5xx.alarm_name
}
