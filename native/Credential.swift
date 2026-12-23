import Foundation
import Security

let query: [String:Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "RelayForge.GitHub",
    kSecAttrAccount as String: "relayforge"
]
let action = CommandLine.arguments.last!
var status: OSStatus
switch action {
case "set":
    guard let pointer = getpass("Read-only GitHub token: ") else { exit(1) }
    let secret = Data(bytes: pointer, count: strlen(pointer))
    guard !secret.isEmpty else { exit(1) }
    let value = [kSecValueData as String: secret]
    status = SecItemUpdate(query as CFDictionary, value as CFDictionary)
    if status == errSecItemNotFound {
        status = SecItemAdd(query.merging(value){ _,new in new } as CFDictionary,nil)
    }
case "delete": status = SecItemDelete(query as CFDictionary)
case "status": status = SecItemCopyMatching(query as CFDictionary,nil)
default: print("Choose set, delete or status"); exit(1)
}
if status == errSecItemNotFound { print("No saved token"); exit(0) }
guard status == errSecSuccess else { print("Keychain error \(status)"); exit(1) }
print(action == "delete" ? "Token removed" : "Token stored in Keychain")
