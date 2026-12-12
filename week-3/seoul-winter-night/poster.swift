// 서울의 겨울밤 포스터. 실행: swift poster.swift <canvas-fonts 폴더>
import Foundation
import CoreGraphics
import CoreText
import ImageIO
import UniformTypeIdentifiers

let W: CGFloat = 2480, H: CGFloat = 3508, M: CGFloat = 180
let cs = CGColorSpace(name: CGColorSpace.sRGB)!
let ctx = CGContext(data: nil, width: Int(W), height: Int(H), bitsPerComponent: 8, bytesPerRow: 0,
                    space: cs, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
ctx.translateBy(x: 0, y: H); ctx.scaleBy(x: 1, y: -1)

// 고정 시드 난수 (실행할 때마다 같은 그림)
var seed: UInt64 = 20261222
func rnd() -> CGFloat {
    seed = seed &* 6364136223846793005 &+ 1442695040888963407
    return CGFloat(seed >> 33) / CGFloat(1 << 31)
}
func rnd(_ a: CGFloat, _ b: CGFloat) -> CGFloat { a + (b - a) * rnd() }

func col(_ hex: Int, _ a: CGFloat = 1) -> CGColor {
    CGColor(colorSpace: cs, components: [CGFloat(hex >> 16 & 255) / 255, CGFloat(hex >> 8 & 255) / 255, CGFloat(hex & 255) / 255, a])!
}
let cream = 0xEDE6D6, amber = 0xF2B45C, slate = 0x7F93B8, red = 0xD9574A

func dot(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ c: CGColor) {
    ctx.setFillColor(c); ctx.fillEllipse(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
}
func rect(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ c: CGColor) {
    ctx.setFillColor(c); ctx.fill(CGRect(x: x, y: y, width: w, height: h))
}
func line(_ x1: CGFloat, _ y1: CGFloat, _ x2: CGFloat, _ y2: CGFloat, _ c: CGColor, _ w: CGFloat = 2) {
    ctx.setStrokeColor(c); ctx.setLineWidth(w); ctx.setLineCap(.round)
    ctx.move(to: CGPoint(x: x1, y: y1)); ctx.addLine(to: CGPoint(x: x2, y: y2)); ctx.strokePath()
}
func ring(_ x: CGFloat, _ y: CGFloat, _ r: CGFloat, _ c: CGColor, _ w: CGFloat = 2) {
    ctx.setStrokeColor(c); ctx.setLineWidth(w); ctx.strokeEllipse(in: CGRect(x: x - r, y: y - r, width: r * 2, height: r * 2))
}

// 글꼴
let fontDir = CommandLine.arguments[1]
func fileFont(_ file: String, _ size: CGFloat) -> CTFont {
    let url = URL(fileURLWithPath: fontDir).appendingPathComponent(file) as CFURL
    let d = (CTFontManagerCreateFontDescriptorsFromURL(url) as! [CTFontDescriptor])[0]
    return CTFontCreateWithFontDescriptor(d, size, nil)
}
func sys(_ name: String, _ size: CGFloat) -> CTFont { CTFontCreateWithName(name as CFString, size, nil) }

enum Align { case left, center, right }
@discardableResult
func text(_ s: String, _ f: CTFont, _ c: CGColor, _ x: CGFloat, _ y: CGFloat, track: CGFloat = 0, _ align: Align = .left) -> CGFloat {
    let attr = NSAttributedString(string: s, attributes: [
        NSAttributedString.Key(kCTFontAttributeName as String): f,
        NSAttributedString.Key(kCTForegroundColorAttributeName as String): c,
        NSAttributedString.Key(kCTKernAttributeName as String): track])
    let l = CTLineCreateWithAttributedString(attr)
    let w = CGFloat(CTLineGetTypographicBounds(l, nil, nil, nil)) - track
    let px = align == .left ? x : (align == .center ? x - w / 2 : x - w)
    ctx.textMatrix = CGAffineTransform(scaleX: 1, y: -1)
    ctx.textPosition = CGPoint(x: px, y: y)
    CTLineDraw(l, ctx)
    return w
}

// 1. 하늘
let sky = CGGradient(colorsSpace: cs, colors: [col(0x080D1C), col(0x0F1A33), col(0x1C2E52), col(0x34486E)] as CFArray,
                     locations: [0, 0.35, 0.58, 0.72])!
ctx.drawLinearGradient(sky, start: .zero, end: CGPoint(x: 0, y: H), options: [.drawsAfterEndLocation])

// 2. 달과 관측 고리
let mx: CGFloat = 1700, my: CGFloat = 1130, mr: CGFloat = 215
for i in 0..<50 { dot(mx, my, mr + CGFloat(50 - i) * 3.6, col(cream, 0.0028)) }
dot(mx, my, mr, col(cream))
ctx.saveGState()
ctx.addEllipse(in: CGRect(x: mx - mr, y: my - mr, width: mr * 2, height: mr * 2)); ctx.clip()
for _ in 0..<9000 {
    let a = rnd(0, .pi * 2), d = sqrt(rnd()) * mr
    let x = mx + cos(a) * d, y = my + sin(a) * d
    dot(x, y, rnd(1.2, 3.6), col(0x8A8676, 0.06))
}
for (sx0, sy0, sr) in [(-78, -62, 66), (-30, -96, 46), (-104, -4, 40), (-22, -28, 52), (52, 40, 44), (86, 78, 50), (38, 108, 30)] as [(CGFloat, CGFloat, CGFloat)] {
    for _ in 0..<Int(sr * 9) {
        let a = rnd(0, .pi * 2), d = sqrt(rnd()) * sr
        dot(mx + sx0 + cos(a) * d, my + sy0 + sin(a) * d, rnd(2, 7), col(0x8A8676, 0.055))
    }
}
ctx.restoreGState()
ring(mx, my, 295, col(cream, 0.24), 1.6)
ring(mx, my, 385, col(cream, 0.11), 1.6)
for i in 0..<120 {
    let a = CGFloat(i) / 120 * .pi * 2, len: CGFloat = i % 10 == 0 ? 26 : 11
    line(mx + cos(a) * 295, my + sin(a) * 295, mx + cos(a) * (295 + len), my + sin(a) * (295 + len), col(cream, 0.32), 1.6)
}
dot(mx + cos(-0.62) * 385, my + sin(-0.62) * 385, 8, col(cream, 0.85))

// 3. 눈: 살짝 어긋난 격자, 아래로 갈수록 촘촘하게. 글자 자리는 비운다.
let clear: [CGRect] = [
    CGRect(x: 120, y: 120, width: 2240, height: 590),   // 제목
    CGRect(x: 130, y: 830, width: 200, height: 800),    // 온도 눈금
    CGRect(x: 420, y: 1370, width: 660, height: 190)]   // 주석
var gy: CGFloat = 150
while gy < 2150 {
    var gx: CGFloat = 90
    while gx < W - 70 {
        let x = gx + rnd(-30, 30), y = gy + rnd(-30, 30)
        let density = 0.20 + 0.65 * (y / 2150)
        if rnd() < density && hypot(x - mx, y - my) > 420 && !clear.contains(where: { $0.contains(CGPoint(x: x, y: y)) }) {
            let big = rnd() < 0.035 && hypot(x - mx, y - my) > 640 && y < 1600
            dot(x, y, big ? rnd(5, 7) : rnd(1.4, 3.4), col(cream, big ? 0.75 : rnd(0.18, 0.6)))
        }
        gx += 74
    }
    gy += 70
}

// 4. 산 능선: 화강암 봉우리를 등고선처럼 겹쳐 긋는다
func ridge(_ pts: [(CGFloat, CGFloat)], rough: CGFloat) -> [CGPoint] {
    var out: [CGPoint] = []
    var x: CGFloat = 0, n: CGFloat = 0
    while x <= W {
        var i = 0
        while i < pts.count - 2 && x > pts[i + 1].0 { i += 1 }
        let t = (x - pts[i].0) / (pts[i + 1].0 - pts[i].0)
        let s = t * t * (3 - 2 * t)
        n = n * 0.82 + rnd(-rough, rough) * 0.18
        out.append(CGPoint(x: x, y: pts[i].1 + (pts[i + 1].1 - pts[i].1) * (t * 0.5 + s * 0.5) + n * 3))
        x += 8
    }
    return out
}
func mountain(_ r: [CGPoint], fill: Int, stroke: CGFloat, layers: Int, gap: CGFloat) {
    ctx.beginPath(); ctx.move(to: CGPoint(x: 0, y: H)); ctx.addLines(between: [CGPoint(x: 0, y: H)] + r + [CGPoint(x: W, y: H)])
    ctx.closePath(); ctx.setFillColor(col(fill)); ctx.fillPath()
    for k in 0..<layers {
        let f = CGFloat(k)
        let p = r.enumerated().map { CGPoint(x: $0.element.x, y: $0.element.y + f * gap + sin(CGFloat($0.offset) * 0.09 + f * 0.7) * f * 1.1) }
        ctx.beginPath(); ctx.addLines(between: p)
        ctx.setStrokeColor(col(cream, stroke * (1 - f / CGFloat(layers)))); ctx.setLineWidth(k == 0 ? 2.6 : 1.5); ctx.strokePath()
    }
}
let far = ridge([(0, 2010), (260, 1900), (520, 1960), (820, 1760), (960, 1830), (1080, 1700), (1250, 1850), (1540, 1930), (1830, 1780), (2010, 1860), (2200, 1740), (2480, 1900)], rough: 14)
mountain(far, fill: 0x1A2949, stroke: 0.42, layers: 13, gap: 19)
let near = ridge([(0, 2170), (230, 2060), (520, 1925), (760, 2090), (1060, 2230), (1500, 2170), (1900, 2250), (2480, 2130)], rough: 6)
mountain(near, fill: 0x111D36, stroke: 0.34, layers: 11, gap: 17)

// 남산의 탑
let tx: CGFloat = 520, base = near[Int(tx / 8)].y + 4
rect(tx - 9, base - 190, 18, 190, col(cream, 0.85))
rect(tx - 30, base - 232, 60, 46, col(cream, 0.92))
rect(tx - 20, base - 252, 40, 14, col(cream, 0.8))
line(tx, base - 252, tx, base - 350, col(cream, 0.85), 4)
for i in 0..<5 { rect(tx - 23 + CGFloat(i) * 11, base - 214, 6, 9, col(amber)) }
for i in 0..<20 { dot(tx, base - 355, CGFloat(20 - i) * 1.7, col(red, 0.012)) }
dot(tx, base - 355, 6, col(red))

// 5. 도시: 아파트 동의 창 격자
var lit: [(CGFloat, CGFloat)] = []
let floorY: CGFloat = 2790
var front: [(CGFloat, CGFloat, CGFloat)] = []
var fx: CGFloat = -60
while fx < W { let w = rnd(150, 300); front.append((fx, rnd(2500, 2660), w)); fx += w + rnd(20, 90) }
func cut(_ r: CGRect) -> Bool {
    front.contains { let f = CGRect(x: $0.0, y: $0.1, width: $0.2, height: floorY - $0.1).insetBy(dx: -3, dy: -3)
        return f.intersects(r) && !CGRect(x: $0.0, y: $0.1, width: $0.2, height: floorY - $0.1).contains(r) }
}
func block(_ x: CGFloat, _ top: CGFloat, _ w: CGFloat, _ fill: Int, _ warm: CGFloat, behind: Bool = false) {
    rect(x, top, w, floorY - top, col(fill))
    line(x, top, x + w, top, col(cream, 0.4), 2)
    var y = top + 24
    while y < floorY - 22 {
        var wx = x + 15
        while wx + 15 <= x + w - 10 {
            let p = rnd()
            if behind && cut(CGRect(x: wx, y: y, width: 14, height: 18)) { }
            else if p < warm { rect(wx, y, 14, 18, col(amber, rnd(0.6, 1))); lit.append((wx + 7, (y - 2150) / 600)) }
            else { rect(wx, y, 14, 18, col(slate, p < 0.5 ? 0.2 : 0.09)) }
            wx += 27
        }
        y += 34
    }
}
var x: CGFloat = -20
while x < W {                       // 뒤쪽 줄
    let w = rnd(110, 210); block(x, rnd(2290, 2470), w, 0x0D172D, 0.09, behind: true); x += w + rnd(8, 40)
}
for (bx0, top, w) in front { block(bx0, top, w, 0x091123, 0.17) }   // 앞쪽 줄

// 6. 온기 하나를 지목한다
let hx: CGFloat = 930, hy: CGFloat = 2395
dot(hx, hy, 52, col(0x091123))
for i in 0..<20 { dot(hx, hy, 50 - CGFloat(i) * 2.2, col(amber, 0.014)) }
rect(hx - 13, hy - 17, 26, 34, col(0xFFD58A))
ring(hx, hy, 52, col(cream, 0.9), 2)
line(hx, hy - 52, hx, 1520, col(cream, 0.55), 1.8)
line(hx, 1520, 440, 1520, col(cream, 0.55), 1.8)
dot(440, 1520, 6, col(cream))
text("창 하나의 온기", sys("AppleMyungjo", 52), col(cream), 440, 1442, track: 6)
text("inside +22°C  /  outside −11°C", fileFont("DMMono-Regular.ttf", 30), col(amber), 440, 1494, track: 1)

// 온도 눈금
let sx: CGFloat = M
line(sx, 860, sx, 1600, col(cream, 0.45), 1.6)
for i in 0...40 {
    let y = 860 + CGFloat(i) * 18.5
    line(sx, y, sx + (i % 10 == 0 ? 36 : 16), y, col(cream, i % 10 == 0 ? 0.8 : 0.35), 1.6)
    if i % 10 == 0 { text(["−2°", "−5°", "−8°", "−11°", "−14°"][i / 10], fileFont("DMMono-Regular.ttf", 28), col(cream, 0.7), sx + 52, y + 10) }
}
dot(sx, 860 + 30 * 18.5, 10, col(amber))

// 7. 한강: 다리와 물빛
rect(0, floorY, W, H - floorY, col(0x070D1D))
var wy = floorY + 24
while wy < 3130 {
    var wx: CGFloat = rnd(0, 60)
    let fade = 1 - (wy - floorY) / 420
    while wx < W {
        let len = rnd(14, 70)
        line(wx, wy, wx + len, wy, col(slate, rnd(0.06, 0.24) * fade), 2.4)
        wx += len + rnd(20, 80)
    }
    wy += 19
}
for (lx, depth) in lit where rnd() < 0.42 {
    let n = Int(rnd(8, 12 + 8 * depth))
    for k in 0..<n {
        let y = floorY + 30 + CGFloat(k) * 19 + rnd(-3, 3), half = rnd(4, 17)
        line(lx - half + rnd(-6, 6), y, lx + half, y, col(amber, 0.72 * (1 - 0.85 * CGFloat(k) / CGFloat(n))), 3)
    }
}
let deck: CGFloat = 2900
rect(0, deck, W, 16, col(0x070D1D))
line(0, deck, W, deck, col(cream, 0.75), 2.4)
line(0, deck + 16, W, deck + 16, col(cream, 0.25), 1.5)
var bx: CGFloat = -100
while bx < W {
    ctx.beginPath(); ctx.move(to: CGPoint(x: bx, y: deck + 92))
    ctx.addQuadCurve(to: CGPoint(x: bx + 320, y: deck + 92), control: CGPoint(x: bx + 160, y: deck - 36))
    ctx.setStrokeColor(col(cream, 0.3)); ctx.setLineWidth(1.8); ctx.strokePath()
    line(bx, deck + 16, bx, deck + 100, col(cream, 0.45), 3)
    bx += 320
}
var px: CGFloat = 60
while px < W { line(px, deck - 26, px, deck, col(cream, 0.4), 1.5); dot(px, deck - 30, 5, col(amber)); px += 80 }

// 8. 제목
let myeongjo = sys("AppleMyungjo", 256)
text("서울의 겨울밤", myeongjo, col(cream), W / 2, 468, track: 30, .center)
let italiana = fileFont("Italiana-Regular.ttf", 66)
let ew = text("SEOUL  ·  A  WINTER  NIGHT", italiana, col(cream, 0.9), W / 2, 610, track: 16, .center)
line(M, 588, W / 2 - ew / 2 - 56, 588, col(cream, 0.4), 1.6)
line(W / 2 + ew / 2 + 56, 588, W - M, 588, col(cream, 0.4), 1.6)
text("OBSERVATION No. 12", fileFont("DMMono-Regular.ttf", 28), col(cream, 0.55), M, 200, track: 5)
text("WINTER SOLSTICE", fileFont("DMMono-Regular.ttf", 28), col(cream, 0.55), W - M, 200, track: 5, .right)

// 9. 하단 정보
rect(0, 3140, W, H - 3140, col(0x070D1D))
line(M, 3172, W - M, 3172, col(cream, 0.5), 1.8)
text("눈결미술관 겨울 기획전", sys("AppleMyungjo", 62), col(cream), M, 3268, track: 5)
text("2026. 12. 18 — 2027. 2. 28", fileFont("DMMono-Regular.ttf", 36), col(cream, 0.75), M, 3332, track: 2)
text("NUNGYEOL MUSEUM OF ART", italiana, col(cream), W - M, 3264, track: 8, .right)
text("37°33′59″N   126°58′41″E", fileFont("DMMono-Regular.ttf", 36), col(cream, 0.75), W - M, 3332, track: 2, .right)

// 10. 종이 결
for _ in 0..<260_000 { rect(rnd(0, W), rnd(0, H), 2, 2, col(rnd() < 0.5 ? 0xFFFFFF : 0x000000, 0.035)) }

let out = URL(fileURLWithPath: "seoul-winter-night.png") as CFURL
let dst = CGImageDestinationCreateWithURL(out, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dst, ctx.makeImage()!, [kCGImagePropertyDPIWidth: 300, kCGImagePropertyDPIHeight: 300] as CFDictionary)
CGImageDestinationFinalize(dst)
print("saved")
