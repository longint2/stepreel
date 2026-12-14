# StepReel · 随版本更新的产品教程

让 Agent 按一份 JSON 配方操作浏览器，从画面里读取日期、金额和状态，生成图文教程、可点击的离线演示和可选的无声短片。适合本地 HTML 或本机开发服务器。

[体验中文演示](https://longint2.github.io/stepreel/zh.html) · [查看教程失效案例](https://longint2.github.io/stepreel/review.html) · [下载演示素材](https://github.com/longint2/stepreel/releases/latest/download/stepreel-demos.zip)

## 两次点击生成第一份教程

安装依赖后执行下面这条命令。工具会按顺序点击两次，读取页面显示的金额，输出三步教程和一份可编辑的 recipe.json。请使用带有可见文字的控件。含有复杂输入、图标或异步等待的流程可以直接编写配方。

```sh
node cli.mjs quick examples/cost.html --locale zh-CN --click '#pick' --click '#week' --result '#value' -o build/week
```

## 运行

需要 Node.js 20 及以上和 Chrome。也可以用 STEPREEL_CHROME 指定 Chromium 路径。首次安装需要下载 Playwright Core。配套演示使用合成数据，运行时无需模型密钥。

```sh
npm ci
node cli.mjs map examples/cost.html --locale zh-CN --do '[["click","#pick"]]'
node cli.mjs run examples/cost.json -o build/first
node cli.mjs run examples/sheets.json -o build/orders
node cli.mjs run examples/cost.json -o build/second --against build/first/result.json
node examples/drift.mjs
npm test
```

每次请指定一个新目录，避免覆盖已经审核过的结果。打开 build/first/index.html，点橙色边框、章节或播放按钮。这个页面可以单独分享。发 Markdown 教程时，请连同目录里的 PNG 一起复制。

生成 MP4 和 WebVTT 字幕需要支持 libx264 的 FFmpeg，可以放在 PATH 中，或用 FFMPEG 指向可执行文件。每个步骤播放 5 秒，使用实际操作后的截图和局部缩放。

```sh
node cli.mjs run examples/cost.json -o build/movie --video
```

## 重做视频，无需再次操作应用

保留已通过检查的 result.json 和同目录 PNG。以下三种方式任选一种，均需要 FFmpeg。镜头和指针根据步骤中的重点位置生成。

```sh
node cli.mjs render build/first -o build/silent
node cli.mjs render build/first -o build/spoken --narrate
node cli.mjs render build/first -o build/recorded --audio my-voice
```

- --narrate 优先使用已安装的 Qwen3-TTS，其次使用 Kokoro，最后使用 macOS 系统语音。也可用 --voice qwen:serena、--voice qwen:vivian、--voice kokoro:62 或 --voice system 指定。
- --audio 接收按步骤 id 命名的 WAV 文件，如 my-voice/week.wav。公开演示请使用拥有发布权限的录音。
- run 和 quick 也能直接加 --narrate 或 --audio。可用 seconds 指定单步播放时长，范围为 2 到 60 秒。长配音会自动延长对应镜头，字幕时间同步调整。

## 可选的本地语音模型

用 Python 3.12 或 3.13 安装一种即可。安装时下载模型与依赖，合成时在本机运行。仅用自备录音时无需安装 Python。

```sh
# Apple 芯片 Mac，约 2.3 GB 模型
python3 tools/setup_voice.py --qwen
# 轻量备选，模型压缩包约 147 MB
python3 tools/setup_voice.py
```

[Qwen3-TTS](https://huggingface.co/mlx-community/Qwen3-TTS-12Hz-1.7B-CustomVoice-4bit) 默认中文 Serena、英文 Ryan。[Kokoro](https://github.com/k2-fsa/sherpa-onnx/issues/1942) 可指定 0 到 102 号音色。已下载压缩包的用户可把 kokoro-int8-multi-lang-v1_1.tar.bz2 作为安装脚本参数。

在配方中用 say 保留屏幕上的精确信息，用可选的 speak 写口语化讲稿，两者均可引用同一组字段。例如 `"speak": "按示例单价算，这七天折合{sum}。"`。修改讲稿后先用 run 重新生成，切换音色时可直接用 render。合成语音时 VTT 使用讲稿，时长跟随语音，默认最短约 2.6 秒。发布前请试听数字读法和不同镜头间的音色。

## 交给 Agent 使用

[技能文件](skills/stepreel/SKILL.md)随项目提供。map 列出可见控件与选择器。参考 [AgentCost](examples/cost.json) 或 [OpenSheetDiff](examples/sheets.json) 修改配方。page 相对配方文件解析。步骤按顺序执行，reset 会重新打开一个独立页面。do 支持 click、fill、select、press。异步操作后可以用 wait 等待结果元素出现。

focus 定位截图中的重点，read 读取指定元素的文本，say 用占位符填入结果，expect 指定独立的预期文本。建议把日期、筛选条件与金额一起核对。对照旧报告时保留步骤 id，用 --against 指向人工确认过的 result.json。

- 退出码 0 表示操作和指定检查通过。标准输出仅返回摘要，完整事实保存在 result.json。
- 退出码 1 表示需要复核。review 表示内容变化，blocked 表示当前步骤失败，skipped 表示依赖前一步而未执行。此时保留草稿，跳过视频导出。
- 退出码 2 表示参数、环境或导出错误。

打开 build/changes/review/index.html 查看人为构造的失败实验。日期改变但金额相同，另一处金额从 6.93 改为 8.11，最后移除一个日期按钮。所有异常仅存在于测试副本。

数字对比只覆盖配方声明的事实与基线。请另行检查界面遮挡、文字内容和隐私。仅使用可信本机页面，操作本机服务仍可能修改数据。视频使用截图讲解和模拟指针。两个示例的回传文本计数方法见 [README](README.md#context-measurement)。
