> **建议先安装 [GBY-Plugin Shelf 插件快捷栏](https://github.com/22646998/GBY-Plugin-Shelf/releases/latest)**，方便在 Sketch 画布右侧快速打开和切换已安装的插件。本插件也可单独使用。

# GBY-Split Shape · 图形分割

按行列等分图形，精确控制间距和边距。

**[下载 GBY-Split Shape v0.1.6（ZIP）](https://github.com/22646998/GBY-Split-Shape/releases/download/v0.1.6/GBY-Split-Shape-0.1.6.zip)**　·　适用于 macOS 上的 Sketch

![GBY-Split Shape v0.1.6 · 图形分割面板与示例](preview.png)

**支持二次编辑。** 每个分块都是独立的 Sketch 图层，可分别移动、缩放或调整样式。即使选择了自动编组，也可以进入组内继续编辑。

## 安装

1. 下载上方的 ZIP 文件并解压。
2. 双击 `GBY-Split Shape.sketchplugin`，在 Sketch 中确认安装。
3. 打开 Sketch 的「插件」菜单，选择「GBY-Split Shape」中的「图形分割侧栏」。

选择「插件 → GBY-Split Shape → 关闭面板」可关闭这个插件的面板。双箭头可收起面板，其他插件和设计稿保持打开。

## 版本更新

从 v0.1.6 起，Sketch 会根据[版本信息](appcast.json)检查更新，并在有新版时提示安装。使用早期版本的用户，请先手动安装一次本页的 ZIP。

## 使用

1. 选中待分割的图形，选择预设网格，或填写行数与列数。
2. 设置水平和垂直间距、四周边距，查看每格尺寸。
3. 确认网格后执行分割。可选择在分割后自动编组，或再次调用上次参数。

## 从源码构建

插件源码可二次编辑。修改后可自行重新打包。

[main.js](main.js) 负责与 Sketch 通信，[panel.html](panel.html) 是插件界面，[manifest.json](manifest.json) 定义菜单和命令。

下载完整仓库后，在仓库目录下运行以下命令。构建脚本只使用 Python 3 标准库。

```sh
python3 build.py
```

生成的安装包位于 `dist/GBY-Split-Shape-0.1.6.zip`。

构建时还会生成 dist/appcast.json。发布新版时，先将 ZIP 上传到对应的 GitHub Release，再用构建生成的 JSON 更新仓库根目录的 appcast.json。如果在自己的仓库发布，请同时修改 manifest.json 中的 homepage 和 appcast 地址。
