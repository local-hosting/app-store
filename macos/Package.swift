// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "LocalAppStoreMenuBar",
    platforms: [.macOS(.v13)],
    products: [
        .executable(name: "LocalAppStoreMenuBar", targets: ["LocalAppStoreMenuBar"])
    ],
    targets: [
        .executableTarget(name: "LocalAppStoreMenuBar")
    ]
)
