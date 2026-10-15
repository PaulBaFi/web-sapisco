terraform {
  required_version = ">= 1.9.0, < 2.0.0"

  required_providers {
    vercel = {
      source  = "vercel/vercel"
      version = "= 5.21.1"
    }
  }
}

provider "vercel" {
  # The provider reads VERCEL_API_TOKEN from the environment.
  team = var.vercel_team_id
}
