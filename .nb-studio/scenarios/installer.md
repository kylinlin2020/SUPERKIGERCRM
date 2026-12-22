---
function: Docker installation
---

```json
[
  {
    "key": "installer.bind",
    "title": "Install NocoCRM on a specific IPv4 or IPv6 address",
    "expected": "The installer reports that NocoCRM is ready on the published port and the health endpoint responds at the selected address.",
    "requires": ["docker"]
  },
  {
    "key": "installer.wildcard",
    "title": "Install NocoCRM on all interfaces",
    "expected": "The installer reports that NocoCRM is ready and the health endpoint responds on the matching IPv4 or IPv6 loopback address.",
    "requires": ["docker"]
  }
]
```
