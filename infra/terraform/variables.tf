variable "vercel_team_id" {
  description = "Optional Vercel team ID or slug. Leave null for a personal account."
  type        = string
  default     = null
  nullable    = true
}

variable "web_project_name" {
  description = "Existing Vercel project name for the Astro web application."
  type        = string
  default     = "web-sapisco"
}

variable "tickets_project_name" {
  description = "Existing Vercel project name for the tickets API."
  type        = string
  default     = "api-sapisco-tickets"
}

variable "reports_project_name" {
  description = "Existing Vercel project name for the reports API."
  type        = string
  default     = "api-sapisco-reports"
}
