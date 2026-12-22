# The worker checks expiresAt itself because Firestore TTL cleanup can lag.
resource "google_firestore_field" "discarded_message_expiry" {
  project    = var.project_id
  database   = google_firestore_database.main.name
  collection = "discarded_invoice_messages"
  field      = "expiresAt"

  ttl_config {}
}
