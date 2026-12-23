variable "aws_region" {
  type    = string
  default = "eu-west-2"
}

variable "account_id" {
  type        = string
  description = "Target AWS account. Used to build exact ARNs and to refuse an apply against any other account."

  validation {
    condition     = can(regex("^[0-9]{12}$", var.account_id))
    error_message = "account_id must be 12 digits."
  }
}

variable "name" {
  type    = string
  default = "files-api"
}

variable "github_repository" {
  type        = string
  description = "owner/repo whose deploy job may assume the deploy role."

  validation {
    condition     = can(regex("^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$", var.github_repository))
    error_message = "github_repository must look like owner/repo."
  }
}

variable "github_environment" {
  type    = string
  default = "production"
}

variable "create_github_oidc_provider" {
  type        = bool
  default     = true
  description = "Set to false if the account already has the GitHub OIDC provider."
}

variable "presigned_url_ttl_seconds" {
  type    = number
  default = 300
}

variable "alarm_email" {
  type    = string
  default = ""
}

variable "offline_plan" {
  type        = bool
  default     = false
  description = "Skip the provider's AWS account lookups so a plan runs without credentials."
}
