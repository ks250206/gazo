# gazo（画像） v1.0.0

[日本語ガイド・デモ・API 検索](https://ks250206.github.io/gazo/) · [入門](examples/quickstart/src/main.shiki) · [性能比較](bench) · [3D計測とFFT](examples/volume/src/main.shiki) · [データ拡張](examples/augmentation/src/main.shiki) · [分類用バッチ](examples/folder/src/main.shiki) · [位置合わせ・特徴点マッチング](examples/matching/src/main.shiki) · [形状計測](examples/vision/src/main.shiki) · [接触した円の分離](examples/particles/src/main.shiki) · [テスト](tests)

Image processing, volumetric measurements, FFT filtering, registration and training transforms for Shiki.

Shiki の画像を編集し、領域を分けて測り、学習用のバッチに変換するライブラリです。Shiki 0.14.0、Edition 2026 の標準ライブラリだけを使います。

## v1.0 で変わったこと

- [API 検索](https://ks250206.github.io/gazo/#api)は、関数・メソッド・型とルートの再公開を合わせて268件です。日本語の処理名、引数、型で探せます。
- v0.9.0 の260件の公開宣言を維持しました。従来の `vol.create`、`vol.spacing`、`nd.image` も引き続き使えます。新しく `g.Volume.new`、`g.Spacing.new`、`g.ImageND.new` と、`g.decode_tiff`、`g.encode_tiff` をルートから使えるようにしました。
- [ベンチマーク](bench)では 1024 × 1024 画素でボックス平滑化、Sobel、Sauvola 法を比較しています。平滑化と局所二値化は作業領域を画像幅に比例する量に抑えました。浮動小数点の加算順序が変わるため、しきい値付近などで丸めの差が生じることがあります。
- [公開 API 一覧](api/v1.json)に記録した関数・メソッド・型・再公開について、CI で削除やシグネチャ変更を検出します。新しい宣言は追加できます。数値結果や境界の扱いは別途テストします。

```shiki
import gazo as g
import gazo.volume as vol

let v = g.Volume.new(2, 1, 2, [1.0, 2.0, 3.0, 4.0])?
let p = vol.project(v, vol.Z, vol.Maximum)?
assert p.data == [3.0, 4.0]
```


## 試す

[Shiki 0.14.0](https://github.com/ks250206/shiki-lang/releases/tag/v0.14.0) の CLI を PATH に置いて実行します。

```sh
git clone https://github.com/ks250206/gazo.git
cd gazo
shiki test
(cd examples/quickstart && shiki run)
(cd examples/particles && shiki run)
```

入門例では8×5画素の PNG から孤立点を除き、2領域の面積と重心を `[6, 2, 1.5]`、`[4, 5.5, 2.5]` と出力します。

次の particles サンプルでは接触した円を生成します。4近傍ラベリングで1領域、距離変換に基づく Watershed で2領域になり、画素の縦横を 2 として計測すると面積は 1144 と 1100 です。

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

## 16ビット画像を重ねて立体を測る

```sh
(cd examples/volume && shiki run)
```

[実行例](examples/volume/src/main.shiki)は 40 × 28 画素の断面16枚を合成し、16ビットのマルチページ TIFF に保存して読み戻します。[3Dデモ](https://ks250206.github.io/gazo/#volume)では断面の位置と投影方法を切り替えられます。

```shiki
import gazo.precision as raw
import gazo.volume as vol
import gazo.regions3d as r3

fn measure(bytes: Array[Int]) -> Result[Array[r3.Region], String] {
  let v = raw.decode_tiff(bytes)?.voxels
  let ids = r3.label(r3.otsu(v)?, r3.Faces)?
  r3.measure(ids, vol.spacing(1.0, 1.0, 1.0)?)
}
```

`r3.otsu` は全断面から共通のしきい値を求めます。固定する場合は `r3.threshold(v, level)?` を使い、値が level より大きいボクセルを前景にします。連結条件は面のみの `Faces`（6近傍）、辺も含む `Edges`（18近傍）、頂点も含む `Corners`（26近傍）です。ラベルは背景が 0、前景は最初に見つかった順に 1 から割り当てます。小領域を除くには `r3.remove_small(ids, min_voxels)?` でマスクに戻してから再度ラベルを付けます。

| 領域 | ボクセル数 | 体積 | 表面積 |
| --- | ---: | ---: | ---: |
| 球 | 1,419 | 1,419 | 894 |
| 楕円体 | 513 | 513 | 486 |
| 小さな球 | 257 | 257 | 294 |

ここでは各方向の間隔を 1 にしています。`vol.spacing(dx, dy, dz)` に実際の標本間隔を渡すと、体積はボクセル数 × dx × dy × dz、表面積は画像端を含む露出面の面積の合計になります。階段状の表面を数えるので、滑らかな曲面の面積とは異なります。`diameter` は等体積球の直径です。重心と外接直方体はボクセル単位で、先頭のボクセル中心が (0, 0, 0) です。

### 配列の軸と断面

`vol.create(width, height, depth, data)?` は X が最も速く変化する順で、有限の F64 値を受け取ります。同じ寸法の `Plane` の配列は `vol.stack(planes)?` でまとめられます。多次元データは次のように軸を選びます。

```shiki
import gazo.nd as nd
import gazo.volume as vol

// 時刻、チャンネル、Z、Y、X の順。各添字は 0 から始まる。
let series = nd.image([2, 3, 16, 28, 40], values)?
let frame = nd.select(series, 0, 1)?
let v = nd.volume(nd.select(frame, 0, 2)?)?
let xy = vol.slice(v, vol.Z, 8)?
let xz = vol.slice(v, vol.Y, 4)?
let yz = vol.slice(v, vol.X, 10)?
let mip = vol.project(v, vol.Z, vol.Maximum)?
```

`nd.select` は選択した軸を取り除きます。残った軸が [Z, Y, X] なら `nd.volume`、[Y, X] なら `nd.plane` に渡します。`vol.project` は `Maximum`、`Minimum`、`Mean` に対応します。

### TIFF と画素値の扱い

- `raw.decode_tiff(bytes)?` の `dtype` は元の型、`voxels` は元の数値を F64 で保持します。ページ順を Z として扱い、寸法と型が共通の単一チャンネル BlackIsZero に対応します。標準ライブラリのページ上限は 4,096 枚です。全断面をメモリ上に展開します。
- `import std.tiff as tif` のもとで `raw.encode_tiff(v, raw.U16, tif.Deflate)?` と書くとリトルエンディアンの TIFF が得られます。型は U8・U16・I16・F32・F64、圧縮は Uncompressed・Deflate・PackBits です。整数型に小数や範囲外の値を渡すとエラーになります。F32 は単精度に丸められます。元のタグや解像度の引き継ぎは行いません。
- `std.image.Image` の Gray8・Gray16・F32 と `Plane` は `raw.from_image` と `raw.to_image` で相互変換できます。従来の `g.decode_gray` は単ページの符号なしグレースケール TIFF を 0〜1 に正規化します。表示範囲だけを調整するには `g.preview(plane, low, high)?` を使います。

## 周波数フィルタで周期的な縞を抑える

```shiki
import gazo.frequency as freq
import gazo.volume as vol

let spectrum = freq.fft2(noisy)?
let power = vol.slice(freq.power(spectrum, true)?, vol.Z, 0)?
let clean = freq.filter2(noisy, 1.0, 1.0, freq.Stop(0.23, 0.27), freq.Ideal)?
let smooth = freq.filter3(v, vol.spacing(1.0, 1.0, 2.0)?, freq.Low(0.1), freq.Gaussian)?
```

[デモ](https://ks250206.github.io/gazo/#frequency)は4画素周期の縦縞を追加し、0.25 周期/画素付近の帯域を除きます。元画像との平均絶対誤差は 6,000 から約 1,715 に下がります。指定帯域の輪郭成分も弱まるので、処理前後の差分も確認してください。

- `fft2` と `fft3` は直流成分を先頭に置いた全複素スペクトルを返します。2D の深さは 1 です。`power(s, true)` は直流成分を中央に移し、全要素の和が入力の平均二乗値になるよう正規化します。逆変換は `ifft2` と `ifft3` で実数に戻します。
- 遮断周波数の単位は標本間隔の単位あたりの周期数です。周期境界を仮定し、各方向の間隔を考慮した動径周波数を使います。`Low`、`High`、`Band`、`Stop` を、`Ideal`、`Gaussian`、`Butterworth(次数)`（1〜32）と組み合わせます。理想低域通過は遮断周波数を含みます。
- 低域通過の利得は周波数と遮断周波数の比を t として、Gaussian が exp(−t²/2)、Butterworth が 1/(1+t²ⁿ) です。高域通過は 1 から低域通過の利得を引いた値、帯域通過は下限の高域通過と上限の低域通過の積、帯域阻止はその補数です。同じスペクトルを再利用する場合は `freq.filter(spectrum, pitch, pass, profile)?` に渡します。


## 同じデータ拡張を画像と注釈に適用する

[デモ](https://ks250206.github.io/gazo/#augmentation)では、同じ矢印と円を3通りに変換します。[実行例](examples/augmentation/src/main.shiki)の `scene` で画像、マスク、枠、点を組み立てています。

```shiki
import gazo.augment as aug
import gazo.targets as gt

fn train(src: gt.Sample) -> Result[gt.Sample, String] {
  let window = aug.Window { min_area: 0.6, max_area: 1.0, min_ratio: 0.8, max_ratio: 1.25 }
  let ops = [
    aug.RandomResizedCrop(128, 128, window),
    aug.RandomHorizontalFlip(0.5),
    aug.RandomRotation(15.0),
    aug.ColorJitter(0.2, 0.1, 0.1, 0.05),
    aug.RandomApply(0.3, [aug.GaussianNoise(0.02)]),
  ]
  aug.apply(src, ops, 42)
}
```

- 入力は `gt.plain(image)?` または `gt.sample(image, Some(mask), boxes, points)?` です。RGB8 は双一次補間、同じ大きさの二値マスクは最近傍補間で変換します。アフィン変換で生じる余白は黒、マスクは偽です。
- `Box` は画素の境界を使います。画像全体なら左上が (0, 0)、右下が (幅, 高さ) の半開区間です。各操作で変換した四隅を結ぶ多角形を画像内に切り詰め、軸に平行な外接枠を返します。面積がなくなった枠は除き、残った枠の `id` を保ちます。
- `Keypoint` は左上画素の中心が (0, 0) です。画面外に出た点は順序と `id` を保ち、以後 `visible = false` になります。左右反転時も点の意味や番号は入れ替えません。
- `aug.plan(width, height, ops, seed)?` で抽選した内容を `aug.replay(src, plan)?` で同じ寸法の別画像にも適用できます。色、ノイズ、部分消去は画像だけに作用します。消去後も教師データは保持します。

| 操作 | 引数と抽選方法 |
| --- | --- |
| `RandomCrop(w, h)` / `RandomResizedCrop(w, h, window)` | 前者は指定サイズで切り抜き、後者は切り抜いてから指定サイズに拡縮 |
| `RandomHorizontalFlip(p)` / `RandomVerticalFlip(p)` | それぞれ確率 p で左右または上下に反転 |
| `RandomRotation(degrees)` / `RandomAffine(config)` | 画像中心から ±degrees 度。Affine の translate_x, translate_y は幅と高さに対する最大移動率、min_scale, max_scale は倍率、shear は水平せん断の最大角度（度） |
| `ColorJitter(b, c, s, h)` | 明るさ、コントラスト、彩度をそれぞれ 1±指定値で調整し、色相を ±360h 度ずらす。最初の3引数は 0〜1、h は 0〜0.5 |
| `GaussianNoise(sd)` / `RandomErasing(p, window, fill)` | 0〜1 換算の標準偏差で各成分にノイズを加算。または確率 p で矩形をグレー値 0〜255 で塗りつぶす |
| `RandomApply(p, ops)` / `RandomChoice(ops)` | 確率 p で一連の操作を実行。または候補から1つを等確率で選択 |
| `RandAugment(n, magnitude)` | 強度 0〜30 で幾何・色調変換など独自の12操作から復元抽出して 1〜64 回適用。反転色と自動コントラストは強度によらず適用 |

`Window` は面積比 (0, 1] と縦横比（幅 ÷ 高さ）の範囲です。面積比は一様、縦横比は対数一様に選びます。10回試しても矩形が収まらなければ、拡縮付きクロップは縦横比に合わせて中央を切り抜き、部分消去はスキップします。

## クラス別フォルダから学習用バッチを作る

```sh
(cd examples/folder && shiki run --policy policy.json)
```

[実行例](examples/folder/src/main.shiki)は同梱の `images/bars/` と `images/dots/` から計4枚を読み、CutMix と標準化を行います。クラス名、入力の形状 `[4, 3, 8, 8]`、2クラスの重みを出力します。ファイル操作には `Async` と `FileSystem` の効果を宣言し、読み取りを許可してください。

1. `await data.image_folder("images", 100)?` でファイル名を索引化します（`import gazo.datasets as data`）。上限はディレクトリ込みの探索件数です。直下のフォルダがクラスで、その中のサブフォルダも同じクラスです。PNG、JPEG、BMP、TIFF の拡張子を対象に、クラス名と相対パス順に並べます。ファイル一覧があれば `data.from_paths(root, files)?` でも構築できます。
2. `data.batches(ds.items.len(), 4, true, false, 42)?` で4件ずつシャッフルし、端数も残します。同じ seed ならバッチサイズやシャッフルの有無を変えても各インデックスの変換用 seed は同じです。エポックごとに変える場合は別の seed を渡します。
3. 各バッチを `await data.load(ds, draws, ops)?` で読み込み、RGB8 画像を拡張します。画像の大きさが異なるときは、先に `RandomResizedCrop` で出力サイズをそろえます。
4. 分類用には `mix.batch(items, mix.CutMix, 1.0, 42)?` または `mix.MixUp` が使えます（`import gazo.mix as mix`）。2枚以上の画像を自分以外と組み合わせ、対称ベータ分布から各組の混合比を抽選します。第3引数は分布の α（1e-6〜1e6）です。直接 `mix.mixup(a, b, weight)?` や `mix.cutmix(a, b, weight, seed)?` に1枚目の重みを渡すこともできます。CutMix は貼り付け範囲を画像内に切り詰め、実面積から重みを再計算します。
5. 混合後の各 `Mixed` の `example` を集め、`data.collate(examples, mean, stddev)?` に渡します。返り値の `inputs` は NCHW 順の標準化済み `std.nn.Batch`（最大 1,048,576 要素）、`targets` は各画像のクラス確率です。混合しない場合は `load` の結果を直接渡せます。


## 2 枚の画像で同じ点を探す

```shiki
import gazo as g
import gazo.descriptor as desc
import gazo.matching as m

fn estimate(a: g.Plane, b: g.Plane) -> Result[m.Consensus, String] {
  let left = desc.orb(a, 0.15, 1, 60)?
  let right = desc.orb(b, 0.15, 1, 60)?
  let matches = m.nearest(left, right, 0.85, true)?
  let pairs = m.pairs(left, right, matches)?
  m.ransac(pairs, 1.0, 200, 42)
}
```

[サンプル](examples/matching/src/main.shiki)では合成画像のリングだけを別方向に移動します。`(cd examples/matching && shiki run)` は、元の画像と移動後の画像、モデルと誤差、採用した添字、補正後の画像、補正前後の平均絶対誤差と共通画素数、対応点の順に配列を出力します。[デモ](https://ks250206.github.io/gazo/#matching)で候補と外れ値を切り替えられます。

- `orb` の引数は画像、FAST のしきい値、オクターブ数、出力数の上限です。輝度 0〜1 を想定しています。BRIEF と ORB は半径 12 画素の領域を確保できない点を除外します。256 個の 0 または 1 を F64 配列で保持します。比較パターンは gazo 独自です。
- `sift` は各オクターブで 3 段階の DoG 極値とエッジ応答を調べ、整数座標と主方向 1 つから 128 次元の記述子を作ります。サブピクセル補正は行いません。記述子は gazo 内の同じ方式で比較してください。
- `nearest` は BRIEF・ORB にハミング距離、SIFT にユークリッド距離を使います。上の例では最小距離が第 2 候補の 0.85 倍未満で、双方向に最近傍となる対応だけを残します。比率を 1 にすると第 2 候補の検査を省略できます。
- `ransac` は相似変換 `u = a*x - b*y + tx`、`v = b*x + a*y + ty` を推定します。上の設定は許容誤差 1 画素、最大 200 回、乱数シード 42 です。返り値の `inliers` は入力した対応点配列に対する添字で、`rms` は採用した点の二乗平均平方根誤差です。

## 画像を重ねる

`gazo.transform` の行列は、入力画像の画素中心から出力画像の画素中心への変換を行優先の 3 × 3 で保持します。右方向を x、下方向を y の正とします。`compose(first, second)` は first を先に適用します。

以下では、比較画像から基準画像への対応点を使って射影変換を推定します。反対向きの対応点で推定した行列は `t.inverse` で反転してください。

```shiki
import gazo as g
import gazo.matching as m
import gazo.transform as t
import gazo.edit as edit

fn align_rgb(moving: g.Image, reference: g.Image, pairs: Array[m.Pair]) -> Result[g.Image, String] {
  let fit = t.robust_homography(pairs, 1.5, 200, 42)?
  let coords = t.maps(fit.model, reference.width, reference.height)?
  edit.remap(moving, coords, edit.Bilinear, edit.Constant(0))
}
```

- `affine` は3組以上、`homography` は4組以上の対応点を使います。一直線上に並ぶ点など、解が一意に決まらない配置は避けてください。`robust_homography` は4組ずつ抽出して出力画像の再投影誤差で判定し、採用した点で正規化 DLT による再推定を試みます。
- `maps` は逆写像を計算し、各出力画素が参照する入力画像上の x、y 座標を返します。座標マップは同じサイズの連続画像に再利用できます。`transform.remap` は Plane を双一次補間し、`edit.remap` は RGB8 の補間方式と境界処理を選択できます。
- [デモ](https://ks250206.github.io/gazo/#alignment) は前節の ORB・相似変換による推定結果を使います。リングだけが異なる方向に動く合成例で、共通領域 4,440 画素の平均絶対誤差は 0.1584 から 0.0588 に減少します。

### 平行移動と画像合成

```shiki
import gazo as g
import gazo.registration as reg
import gazo.transform as t

fn combine(a: g.Plane, b: g.Plane) -> Result[reg.Panorama, String] {
  let delta = reg.phase_correlation(a, b, 8)?
  let back = t.translation(-delta.dx, -delta.dy)?
  reg.stitch(a, b, back, 4000000)
}
```

- 位相相関は同じ大きさの2画像間で、最初の画像から2枚目への移動量を周期境界で返します。上の例はピーク付近を局所逆 DFT で 1/8 画素刻みに探索します。探索間隔と実測精度は異なります。繰り返し模様や画像幅・高さの半分を超える移動は曖昧になる場合があります。
- `stitch` と `stitch_rgb` は2枚目から1枚目への行列を使い、各画像端からの距離で重なり部分を重み付けします。`max_pixels` は出力画素数の上限です。出力の `origin_x` と `origin_y` は1枚目の座標系での左上位置、`valid` は少なくとも1枚が寄与した画素、`overlap` は両画像が寄与した画素数です。
- `flow.lucas_kanade` は指定した点をピラミッド上で追跡する疎な光学フローです。入力点と同じ順序で位置と輝度残差の RMS を返します。画像端や平坦な領域、収束しない点は None です。

### カメラとレンズ

```shiki
import gazo as g
import gazo.camera as cam
import gazo.edit as edit

fn rectify(image: g.Image, k: cam.Intrinsics, d: cam.Distortion) -> Result[g.Image, String] {
  let maps = cam.undistort_maps(k, d, image.width, image.height)?
  edit.remap(image, maps, edit.Bilinear, edit.Constant(0))
}
```

`camera.calibrate` は Zhang 法の線形初期推定です。同一カメラで異なる傾きの平面を3視点以上観測し、各視点に平面上の実座標 (x, y) と歪み補正済みの画素位置 (u, v) の組を4つ以上渡します。焦点距離 fx・fy、主点 cx・cy、スキューを画素単位で推定します。

`fit_distortion` は内部パラメータを固定し、理想画素位置から観測画素位置への対応で Brown–Conrady モデルの k1、k2、p1、p2、k3 を推定します。中心からの距離や方向が異なる点を使います。点の自動検出や内部パラメータと歪みの同時最適化は含みません。[合成データでの検証例](tests/registration.shiki)

## モジュール

| モジュール | 機能 |
| --- | --- |
| [gazo](src/lib.shiki) / [raster](src/raster.shiki) | std.image の RGB8、PNG・JPEG 入出力、切り抜き、リサイズ、グレースケール TIFF 読み込み、表示レンジ |
| [gazo.nd](src/nd.shiki) | 多次元配列の軸選択と2D・3D画像への変換 |
| [gazo.volume](src/volume.shiki) | 3Dボリュームの構築、断面、投影、切り出し |
| [gazo.precision](src/precision.shiki) | 画素値を保持したマルチページ TIFF の読み書きと画像型変換 |
| [gazo.regions3d](src/regions3d.shiki) | 3D領域分割、体積、表面積、重心、外接直方体 |
| [gazo.frequency](src/frequency.shiki) | 2D・3D FFT、パワースペクトル、周波数フィルタ |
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
| [gazo.transform](src/transform.shiki) | 幾何変換、アフィン・射影推定、RANSAC、逆写像とワープ |
| [gazo.registration](src/registration.shiki) | 位相相関、サブピクセル推定、2画像の合成 |
| [gazo.flow](src/flow.shiki) | ピラミッド型 Lucas–Kanade による点追跡 |
| [gazo.camera](src/camera.shiki) | 平面によるカメラ校正、レンズ歪みの推定と補正 |
| [gazo.feature](src/feature.shiki) | Harris、Shi–Tomasi、FAST-9 と応答の局所最大抽出 |
| [gazo.descriptor](src/descriptor.shiki) | BRIEF、ORB、SIFT |
| [gazo.matching](src/matching.shiki) | 最近傍照合、相似変換の RANSAC、ゼロ平均正規化相互相関によるテンプレート検索 |
| [gazo.texture](src/texture.shiki) | HOG、LBP、GLCM とコントラスト・非類似度・均質性・エネルギー・相関 |
| [gazo.detect](src/detect.shiki) | LoG・DoG・DoH のスケール空間極値、直線・円の Hough 変換 |
| [gazo.targets](src/targets.shiki) | RGB 画像、二値マスク、物体の枠、キーポイントの同期変換 |
| [gazo.augment](src/augment.shiki) | シード指定によるデータ拡張、RandAugment、変換の再適用 |
| [gazo.mix](src/mix.shiki) | 分類画像とラベルの MixUp・CutMix |
| [gazo.datasets](src/datasets.shiki) | フォルダの索引化、バッチ単位の読み込みと標準化 |
| [gazo.transforms](src/transforms.shiki) | 空間変換の合成、画像とマスクの同期変換、RGB 標準化と NCHW バッチ |

## 直線・円と明暗のかたまりを検出する

```shiki
import gazo as g
import gazo.filter as f
import gazo.detect as detect

fn find_circles(field: g.Plane) -> Result[Array[detect.Circle], String] {
  let edges = f.canny(field, 1.0, 0.2, 0.5)?
  detect.hough_circles(edges, 5, 15, 0.6, 10)
}
```

- この例は半径 5〜15 画素で、円周の 60% 以上にエッジがある候補を最大 10 個返します。画像外の部分も円周の分母に含めます。直線は法線角 θ と符号付き距離 ρ で表し、`x cos(θ) + y sin(θ) = ρ` を満たします。
- `detect.blobs(field, detect.LoG, [1.0, 2.0, 4.0], 0.03, 20)` は指定した標準偏差で明暗の極値を検索します。応答の尺度は手法により異なります。DoH では正の Hessian 行列式を使い、トレースから明暗を判別します。
- `texture.hog` は符号なしの勾配方向と重なりのある 2 × 2 セルで L2-Hys 正規化し、端の不完全なセルは除きます。`lbp` のビット 0 は東で、時計回りに比較します。`glcm` は輝度を 0〜1 に制限した後、指定した階調数に等間隔で量子化します。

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
shiki doc --frontend stage0 --format json > /tmp/gazo-api.json
node scripts/api.mjs /tmp/gazo-api.json
(cd examples/vision && shiki run) > /tmp/gazo-vision
(cd examples/matching && shiki run) > /tmp/gazo-matching
(cd examples/folder && shiki run --policy policy.json)
(cd examples/augmentation && shiki run) > /tmp/gazo-augmentation
(cd examples/volume && shiki run) > /tmp/gazo-volume
node scripts/docs.mjs /tmp/gazo-matching /tmp/gazo-augmentation /tmp/gazo-volume < /tmp/gazo-vision
```

API 宣言と [日本語の解説](api/ja.txt) から `docs/api.js` を生成します。API の説明を追加するときは `api/ja.txt` にモジュール名、関数名、説明を既存の行と同じ形式で記入します。

[比較テスト](tests/reference.shiki) の期待値は OpenCV・scikit-image・SciPy の小さな数値配列から生成しています。再生成する場合のみ、NumPy、opencv-python-headless、scikit-image 0.26、SciPy のある環境で `python scripts/reference.py > tests/reference.shiki` を実行します。通常のテストには Python は不要です。

[3Dの比較テスト](tests/science_reference.shiki)は NumPy の多次元 FFT と SciPy の連結成分を使って検証します。期待値は `python scripts/science_reference.py > tests/science_reference.shiki` で再生成できます。

## License

[MIT](LICENSE)
