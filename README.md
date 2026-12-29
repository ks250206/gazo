# gazo（画像） v0.5.0

[日本語ガイド・デモ・API 検索](https://ks250206.github.io/gazo/) · [形状計測](examples/vision/src/main.shiki) · [接触した円の分離](examples/particles/src/main.shiki) · [テスト](tests)

Image processing, quantitative measurements and paired training transforms for Shiki.

Shiki の画像を編集し、領域を分けて測り、学習用のバッチに変換するライブラリです。Shiki 0.14.0、Edition 2026 の標準ライブラリだけを使います。

## 試す

[Shiki 0.14.0](https://github.com/ks250206/shiki-lang/releases/tag/v0.14.0) の CLI を PATH に置いて実行します。

```sh
git clone https://github.com/ks250206/gazo.git
cd gazo
shiki test
(cd examples/particles && shiki run)
```

このサンプルでは接触した円を生成します。4近傍ラベリングで1領域、距離変換に基づく Watershed で2領域になり、画素の縦横を 2 として計測すると面積は 1144 と 1100 です。

別のプロジェクトでは隣に gazo を置き、`shiki add gazo --path ../gazo` で追加します。

```shiki
import gazo as g
import gazo.segmentation as seg
import gazo.measure as measure

fn analyze(bytes: Array[Int]) -> Result[Array[measure.Region], String] {
  let field = g.decode_gray(bytes)?
  let mask = seg.otsu(field)?
  let labels = seg.watershed(mask, None)?
  measure.regions(labels, 2.0, 2.0)
}
```

## モジュール

| モジュール | 機能 |
| --- | --- |
| [gazo](src/lib.shiki) / [raster](src/raster.shiki) | std.image の RGB8、PNG・JPEG 入出力、切り抜き、リサイズ、グレースケール TIFF 読み込み、表示レンジ |
| [gazo.io](src/io.shiki) | 24 ビット非圧縮 BMP、単ページ TIFF、JPEG EXIF・TIFF IFD0 の向きと DPI |
| [gazo.color](src/color.shiki) | sRGB、HSV、HSL、XYZ、Lab、YCbCr、RGBA 合成 |
| [gazo.edit](src/edit.shiki) | 明度・彩度・コントラスト・ガンマ、サムネイル、補間・回転・余白 |
| [gazo.draw](src/draw.shiki) | 線・円・矩形・3 × 5 の英数字 |
| [gazo.exposure](src/exposure.shiki) | ヒストグラム、LUT、均等化、CLAHE |
| [gazo.filter](src/filter.shiki) | Gaussian・Median・Box・Bilateral、Sobel・Scharr・Prewitt・Roberts・Laplacian・Canny、鮮鋭化 |
| [gazo.restoration](src/restoration.shiki) | 非局所平均、全変動、Rolling Ball、多項式背景、Wiener、Richardson–Lucy |
| [gazo.morphology](src/morphology.shiki) | 近傍演算、白・黒ハット、二値再構成、穴埋め、面積フィルタ、細線化、内接円と局所厚さ |
| [gazo.segmentation](src/segmentation.shiki) | 大津法・多値大津法、Niblack、Sauvola、連結成分、距離変換、Watershed、領域成長、SLIC、Random Walker、Chan–Vese |
| [gazo.contour](src/contour.shiki) | 境界追跡、凸包、最小外接円・回転外接矩形、Feret 径、楕円近似、スネーク |
| [gazo.measure](src/measure.shiki) | 領域・輝度統計、形状記述子、最近傍、円相当径の分布、ラインプロファイル |
| [gazo.transforms](src/transforms.shiki) | 空間変換の合成、画像とマスクの同期変換、RGB 標準化と NCHW バッチ |

## 画像の編集と入出力

```shiki
import gazo as g
import gazo.edit as edit
import gazo.color as color

fn prepare(image: g.Image) -> Result[g.Image, String] {
  let lab = color.channels(image, color.Lab)?
  let restored = color.rgb(lab)?
  let turned = edit.rotate(restored, 15.0, edit.Bicubic, edit.Reflect)?
  edit.resample(turned, 256, 256, edit.Lanczos)
}
```

- 編集は RGB8 を基本とします。半透明の画像は `color.over(foreground, background)` で RGB に合成できます。HSV/HSL の色相は度、XYZ/Lab は D65、YCbCr はフルレンジ BT.601 です。
- `edit.rotate` は中心を固定した時計回りの回転で、出力サイズは変わりません。大幅に縮小する際は必要に応じて平滑化してください。
- `io.metadata` は向きと解像度を取得し、`io.orient` は指定した向きに補正します。メタデータ全体の保存や自動回転は行いません。
- [ブラウザ向け補助コード](examples/browser/codecs.mjs) は WebP・GIF の先頭フレームを PNG に変換します。透過部分は背景色と合成します。WebP 出力には対応するブラウザが必要です。Shiki 単体のコーデックには含まれません。

## 領域を測る

```shiki
import gazo as g
import gazo.segmentation as s
import gazo.morphology as morph
import gazo.measure as m

fn describe(field: g.Plane) -> Result[Array[m.Shape], String] {
  let mask = morph.remove_small(s.otsu(field)?, 10, true)?
  let ids = s.label(mask, true)?
  m.shapes(ids, Some(field), 1.0, 1.0)
}
```

[実行例](examples/vision/src/main.shiki) ではリング、棒、円の入力データ、勾配、マスク、ラベル、計測値を順に出力します。[Pages](https://ks250206.github.io/gazo/#measure) で各段階を確認できます。

## 画像と教師マスク

```shiki
import gazo.transforms as t

// image は RGB8、mask は同じサイズの gazo.Mask
let sample = t.paired(image, mask, [t.Horizontal, t.Clockwise])?
let batch = t.normalize([sample.image],
  [0.485, 0.456, 0.406], [0.229, 0.224, 0.225])?
```

`paired` は Crop、Horizontal、Vertical、Clockwise を順番に適用します。マスクに輝度変換は適用しません。`normalize` は同じ大きさの画像を受け取り、RGB 各成分を (値 / 255 − 平均) / 標準偏差 に変換し、`std.nn.Batch` を返します。上限は N × 3 × H × W で 1,048,576 要素です。

## 計測の前提

- 配列は左上原点の行優先で、添字は `y * width + x`。Plane は F64、Mask は Bool、Labels は背景 0 と正の領域番号を保持します。
- `decode_gray` は PNG・JPEG・24 ビット BMP と単ページの符号なしグレースケール TIFF に対応します。16 ビット TIFF は 8 ビットに丸めず 0〜1 に正規化します。
- `otsu` はしきい値を超えた画素を前景とします。距離変換では画像外も背景です。
- `watershed(mask, None)` は4近傍でつながった距離の極大域を種とします。同じ高さでは先着順で、境界にも領域番号が付きます。ノイズで分割が増える場合は平滑化するか、`Some(markers)` で各前景成分に少なくとも1つ種を置きます。種の番号は 1 から総画素数までです。
- `regions` は同じ番号を1領域として集計します。重心と外接矩形は画素単位です。実測時は dx と dy に画像の校正値を指定し、分割結果を原画像と照合してください。
- `shapes` は画素を四角形とみなして境界を追跡します。輪郭と凸包の座標、Feret 径、面積、周囲長、最近傍重心間距離は dx と dy に従います。角度は右を 0 度、下方向を正とします。長短軸には画素内部の分散を含め、Hu モーメントは画素中心を使用します。
- 円形度は 4π × 面積 / 画素辺の周囲長² です。Crofton 周囲長は別の値です。Solidity は面積 / 凸包面積、Convexity は凸包周長 / 周囲長、Extent は面積 / 軸平行外接矩形の面積です。オイラー数は4近傍の外周数から穴を引きます。
- `random_walker` は種 1 と 2 のうち 2 になる確率を返します。`slic` はグレースケールの局所クラスタリングで、分割後の連結性を強制しません。`chan_vese` は二相の離散更新です。
- `medial` は画素中心の極大内接円と、その画素を覆う最大円の直径を画素単位で返します。大きな領域の内接円探索、非局所平均、反復復元は計算量が大きいため、小領域から試してください。

## 検証とドキュメント更新

```sh
shiki test
(cd examples/vision && shiki run) > /tmp/gazo-vision
node scripts/docs.mjs < /tmp/gazo-vision
```

[比較テスト](tests/reference.shiki) の期待値は OpenCV・scikit-image・SciPy の小さな数値配列から生成しています。再生成する場合のみ、NumPy、opencv-python-headless、scikit-image、SciPy のある環境で `python scripts/reference.py > tests/reference.shiki` を実行します。通常のテストには Python は不要です。

## License

[MIT](LICENSE)
