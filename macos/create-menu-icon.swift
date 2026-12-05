import AppKit

let sourceURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2])
let outputSize = CGSize(width: 64, height: 64)

guard let source = CGImageSourceCreateWithURL(sourceURL as CFURL, nil),
      let sourceImage = CGImageSourceCreateImageAtIndex(source, 0, nil),
      let context = CGContext(
        data: nil,
        width: Int(outputSize.width),
        height: Int(outputSize.height),
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
      ) else {
    exit(1)
}

context.interpolationQuality = .high
context.clear(CGRect(origin: .zero, size: outputSize))
context.draw(sourceImage, in: CGRect(origin: .zero, size: outputSize))

guard var bytes = context.data else {
    exit(1)
}

let pixelCount = Int(outputSize.width * outputSize.height)
let byteBuffer = bytes.assumingMemoryBound(to: UInt8.self)

for index in 0..<pixelCount {
    let offset = index * 4
    let red = Int(byteBuffer[offset])
    let green = Int(byteBuffer[offset + 1])
    let blue = Int(byteBuffer[offset + 2])

    let minimum = min(red, green, blue)
    let maximum = max(red, green, blue)
    let whiteness = (red + green + blue) / 3
    let alpha = whiteness < 238 && maximum - minimum > 8 ? 255 : 0

    byteBuffer[offset] = 0
    byteBuffer[offset + 1] = 0
    byteBuffer[offset + 2] = 0
    byteBuffer[offset + 3] = UInt8(alpha)
}

let width = Int(outputSize.width)
let height = Int(outputSize.height)
var visited = Array(repeating: false, count: pixelCount)
var components: [[Int]] = []

for start in 0..<pixelCount {
    let startOffset = start * 4
    if visited[start] || byteBuffer[startOffset + 3] == 0 {
        continue
    }

    var component: [Int] = []
    var stack = [start]
    visited[start] = true

    while let index = stack.popLast() {
        component.append(index)
        let x = index % width
        let y = index / width

        let neighbors: [(Int, Int)] = [
            (x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1),
        ]

        for (nextX, nextY) in neighbors {
            guard nextX >= 0, nextX < width, nextY >= 0, nextY < height else {
                continue
            }
            let next = nextY * width + nextX
            let nextOffset = next * 4
            if !visited[next] && byteBuffer[nextOffset + 3] != 0 {
                visited[next] = true
                stack.append(next)
            }
        }
    }

    components.append(component)
}

let largest = components.max(by: { $0.count < $1.count }) ?? []
let largestSet = Set(largest)
for index in 0..<pixelCount where !largestSet.contains(index) {
    byteBuffer[index * 4 + 3] = 0
}

guard let outputImage = context.makeImage(),
      let destination = CGImageDestinationCreateWithURL(
        outputURL as CFURL,
        "public.png" as CFString,
        1,
        nil
      ) else {
    exit(1)
}

CGImageDestinationAddImage(destination, outputImage, nil)
if !CGImageDestinationFinalize(destination) {
    exit(1)
}
