# Private sync threat-model requirements

Document trust boundaries, key derivation/wrapping, device pairing, recovery, revocation limits, metadata leakage, backup semantics, replay protection, idempotency and conflict resolution. Do not implement cryptography until protocol is reviewed. Pairing code/QR must not reveal raw vault or recovery key. Treat amount/account conflicts as user-review cases. Revocation prevents future sync but cannot erase data already downloaded to a previously paired device.
