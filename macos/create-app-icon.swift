import AppKit

let sourceURL = URL(fileURLWithPath: CommandLine.arguments[1])
let outputURL = URL(fileURLWithPath: CommandLine.arguments[2])
let size = CGSize(width: 1024, height: 1024)

guard let source = CGImageSourceCreateWithURL(sourceURL as CFURL, nil),
      let sourceImage = CGImageSourceCreateImageAtIndex(source, 0, nil),
      let context = CGContext(
        data: nil,
        width: Int(size.width),
        height: Int(size.height),
        bitsPerComponent: 8,
        bytesPerRow: 0,
        space: CGColorSpace(name: CGColorSpace.sRGB)!,
        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
      ) else {
    exit(1)
}

context.clear(CGRect(origin: .zero, size: size))

let tile = CGMutablePath()
tile.move(to: CGPoint(x: 512, y: 62))
tile.addCurve(to: CGPoint(x: 706, y: 62), control1: CGPoint(x: 630, y: 62), control2: CGPoint(x: 682, y: 62))
tile.addCurve(to: CGPoint(x: 850, y: 94), control1: CGPoint(x: 766, y: 62), control2: CGPoint(x: 818, y: 78))
tile.addCurve(to: CGPoint(x: 930, y: 174), control1: CGPoint(x: 882, y: 110), control2: CGPoint(x: 914, y: 142))
tile.addCurve(to: CGPoint(x: 962, y: 318), control1: CGPoint(x: 946, y: 206), control2: CGPoint(x: 962, y: 258))
tile.addCurve(to: CGPoint(x: 962, y: 706), control1: CGPoint(x: 962, y: 430), control2: CGPoint(x: 962, y: 594))
tile.addCurve(to: CGPoint(x: 930, y: 850), control1: CGPoint(x: 962, y: 766), control2: CGPoint(x: 946, y: 818))
tile.addCurve(to: CGPoint(x: 850, y: 930), control1: CGPoint(x: 914, y: 882), control2: CGPoint(x: 882, y: 914))
tile.addCurve(to: CGPoint(x: 706, y: 962), control1: CGPoint(x: 818, y: 946), control2: CGPoint(x: 766, y: 962))
tile.addCurve(to: CGPoint(x: 318, y: 962), control1: CGPoint(x: 594, y: 962), control2: CGPoint(x: 430, y: 962))
tile.addCurve(to: CGPoint(x: 174, y: 930), control1: CGPoint(x: 258, y: 962), control2: CGPoint(x: 206, y: 946))
tile.addCurve(to: CGPoint(x: 94, y: 850), control1: CGPoint(x: 142, y: 914), control2: CGPoint(x: 110, y: 882))
tile.addCurve(to: CGPoint(x: 62, y: 706), control1: CGPoint(x: 78, y: 818), control2: CGPoint(x: 62, y: 766))
tile.addCurve(to: CGPoint(x: 62, y: 318), control1: CGPoint(x: 62, y: 594), control2: CGPoint(x: 62, y: 430))
tile.addCurve(to: CGPoint(x: 94, y: 174), control1: CGPoint(x: 62, y: 258), control2: CGPoint(x: 78, y: 206))
tile.addCurve(to: CGPoint(x: 174, y: 94), control1: CGPoint(x: 110, y: 142), control2: CGPoint(x: 142, y: 110))
tile.addCurve(to: CGPoint(x: 318, y: 62), control1: CGPoint(x: 206, y: 78), control2: CGPoint(x: 258, y: 62))
tile.addCurve(to: CGPoint(x: 512, y: 62), control1: CGPoint(x: 430, y: 62), control2: CGPoint(x: 394, y: 62))
tile.closeSubpath()

let gradientColors = [
    CGColor(red: 0.97, green: 0.98, blue: 1.00, alpha: 1),
    CGColor(red: 0.90, green: 0.93, blue: 1.00, alpha: 1),
] as CFArray
let locations: [CGFloat] = [0, 1]
guard let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: gradientColors, locations: locations) else {
    exit(1)
}

context.saveGState()
context.addPath(tile)
context.clip()
context.drawLinearGradient(
    gradient,
    start: CGPoint(x: 180, y: 900),
    end: CGPoint(x: 844, y: 124),
    options: []
)
context.restoreGState()

context.saveGState()
context.addPath(tile)
context.clip()

let markRect = CGRect(x: 132, y: 132, width: 760, height: 760)
let markSize = CGSize(width: 760, height: 760)
guard let markContext = CGContext(
    data: nil,
    width: Int(markSize.width),
    height: Int(markSize.height),
    bitsPerComponent: 8,
    bytesPerRow: 0,
    space: CGColorSpace(name: CGColorSpace.sRGB)!,
    bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
) else {
    exit(1)
}
markContext.interpolationQuality = .high
markContext.clear(CGRect(origin: .zero, size: markSize))
markContext.draw(sourceImage, in: CGRect(origin: .zero, size: markSize))

guard var markBytes = markContext.data else {
    exit(1)
}
let markWidth = Int(markSize.width)
let markHeight = Int(markSize.height)
let markPixelCount = markWidth * markHeight
let markBuffer = markBytes.assumingMemoryBound(to: UInt8.self)
for index in 0..<markPixelCount {
    let offset = index * 4
    let red = Int(markBuffer[offset])
    let green = Int(markBuffer[offset + 1])
    let blue = Int(markBuffer[offset + 2])
    let whiteness = (red + green + blue) / 3
    let maximum = max(red, green, blue)
    let minimum = min(red, green, blue)
    if whiteness >= 238 && maximum - minimum < 12 {
        markBuffer[offset + 3] = 0
    }
}
guard let markImage = markContext.makeImage() else {
    exit(1)
}
context.draw(markImage, in: markRect)
context.restoreGState()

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
