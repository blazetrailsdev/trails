variable "name" {
  type    = string
  default = "campfire"
}

variable "region" {
  type    = string
  default = "us-east-1"
}

variable "domain_name" {
  description = "Public hostname, e.g. campfire.example.com"
  type        = string
}

variable "route53_zone_id" {
  description = "Hosted zone that owns domain_name"
  type        = string
}

variable "image_tag" {
  description = "Tag of the image pushed to the ECR repository this stack creates"
  type        = string
  default     = "latest"
}

variable "web_cpu" {
  type    = number
  default = 1024
}

variable "web_memory" {
  type    = number
  default = 2048
}

variable "web_min_tasks" {
  type    = number
  default = 2
}

variable "web_max_tasks" {
  type    = number
  default = 24
}

variable "jobs_min_tasks" {
  type    = number
  default = 1
}

variable "jobs_max_tasks" {
  type    = number
  default = 6
}

variable "db_min_acu" {
  description = "Aurora Serverless v2 floor; 0.5 ACU is about 1 GiB RAM"
  type        = number
  default     = 1
}

variable "db_max_acu" {
  type    = number
  default = 32
}

variable "db_readers" {
  description = "Aurora reader instances; they also autoscale in ACUs"
  type        = number
  default     = 1
}

variable "db_pool_per_task" {
  description = "TRAILS_MAX_THREADS: connections each task opens through RDS Proxy"
  type        = number
  default     = 10
}

variable "single_nat_gateway" {
  description = "One NAT gateway instead of one per AZ: cheaper, one AZ's NAT is a single point of failure"
  type        = bool
  default     = true
}

variable "launch_at" {
  description = "UTC time the HN post goes live, e.g. 2026-12-08T15:00:00Z; capacity is pre-warmed from 2h before"
  type        = string
}

variable "launch_web_min_tasks" {
  description = "Web floor for the first 48h after launch, so the first wave never waits on scale-out"
  type        = number
  default     = 6
}

variable "launch_db_min_acu" {
  description = "Aurora floor for launch day; raise it through tfvars and apply, lower it after"
  type        = number
  default     = 4
}

variable "keep_final_snapshot" {
  description = "Take a snapshot when the stack is destroyed at the end of the two weeks"
  type        = bool
  default     = true
}
