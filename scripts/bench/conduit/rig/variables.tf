variable "region" {
  type    = string
  default = "us-east-1"
}

variable "name" {
  description = "Name tag of the instance; rig.sh finds it by this as RIG_NAME."
  type        = string
  default     = "tdsc-bench"
}

variable "key_name" {
  description = "An existing EC2 key pair for ssh as ubuntu."
  type        = string
}

variable "ssh_cidr" {
  description = "The one CIDR allowed to ssh in, such as your address with /32."
  type        = string
}

variable "instance_type" {
  description = "Eight physical cores: two servers, two k6 groups, their siblings idle."
  type        = string
  default     = "c7i.4xlarge"
}

variable "spot" {
  description = "Run as a persistent spot instance that stops, not terminates, when interrupted."
  type        = bool
  default     = false
}

variable "volume_gb" {
  type    = number
  default = 40
}

variable "trails_repo" {
  type    = string
  default = "https://github.com/blazetrailsdev/trails"
}

variable "challenge_repo" {
  type    = string
  default = "https://github.com/arjaythedev/twelve-dollar-server-challenge"
}

variable "challenge_ref" {
  type    = string
  default = "917f5a82799521b18e6b17c26c746c2b2a8136ef"
}

variable "k6_version" {
  type    = string
  default = "1.3.0"
}
