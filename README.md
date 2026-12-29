# gazo（画像）

[日本語ガイド・粒子分離デモ](https://ks250206.github.io/gazo/) · [サンプル](examples/particles/src/main.shiki) · [テスト](tests/core.shiki)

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

サンプルでは接触した円を生成します。4近傍ラベリングで1領域、距離変換に基づく Watershed で2領域になり、縦横 2 nm/px で計測すると面積は 1144 nm² と 1100 nm² です。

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
| [gazo.edit](src/edit.shiki) | 縦横比を保つサムネイル、チャンネルごとの自動コントラスト |
| [gazo.filter](src/filter.shiki) | Gaussian・Median フィルタ、Sobel 勾配強度 |
| [gazo.morphology](src/morphology.shiki) | 正方形近傍の膨張・収縮・オープニング・クロージング |
| [gazo.segmentation](src/segmentation.shiki) | 固定しきい値、大津法、4・8近傍ラベリング、ユークリッド距離変換、マーカー指定・自動 Watershed |
| [gazo.measure](src/measure.shiki) | 画素数、面積、円相当径、重心、外接矩形、画像端の判定 |
| [gazo.transforms](src/transforms.shiki) | 空間変換の合成、画像とマスクの同期変換、RGB 標準化と NCHW バッチ |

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
- `decode_gray` は PNG・JPEG と単ページの符号なしグレースケール TIFF に対応します。16 ビット TIFF は 8 ビットに丸めず 0〜1 に正規化します。
- `otsu` はしきい値を超えた画素を前景とします。距離変換では画像外も背景です。
- `watershed(mask, None)` は4近傍でつながった距離の極大域を種とします。同じ高さでは先着順で、境界にも領域番号が付きます。ノイズで分割が増える場合は平滑化するか、`Some(markers)` で各前景成分に少なくとも1つ種を置きます。種の番号は 1 から総画素数までです。
- `regions` は同じ番号を1領域として集計します。重心と外接矩形は画素単位です。実測時は dx と dy に画像の校正値を指定し、分割結果を原画像と照合してください。

## License

[MIT](LICENSE)
