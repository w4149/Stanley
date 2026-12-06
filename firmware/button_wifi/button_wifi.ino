/*
 * GOOUUU ESP32-S3-CAM V1.5 (ESP32-S3-N16R8) 微动开关 -> WiFi/WebSocket
 * 版本 1.1.0
 *
 * 接线（最简单，不需要外接电阻）：
 *   微动开关一端  -> GPIO14
 *   微动开关另一端 -> GND
 *   使用 ESP32-S3 内部上拉；按下 = 低电平 = P1D，松开 = P1U。
 *
 * 为什么选 GPIO14（这块板的引脚占用）：
 *   摄像头 4-13 / 15-18，板载 SD 38-40，八线 PSRAM 35-37，
 *   USB 19-20，strapping 0/3/45/46，板载 LED 2 / WS2812 48。
 *   GPIO14 不在以上任何一组，且摄像头排线不影响它。
 *
 * 网络：AP+STA 双模式。
 *   STA 连家里 2.4G WiFi（SSID 见 STA_SSID），静态 IP 192.168.8.50/24，
 *   网关 192.168.8.1，WebSocket 端口 81；电脑连同一个 WiFi，用本地代理访问。
 *   AP 开放热点 BUTTON-S3CAM（192.168.4.1）始终保留作回退：STA 连不上时
 *   电脑可改连该热点，同时把 vite.config.ts 的 proxy target 改回 ws://192.168.4.1:81。
 *   双击工程根目录的 启动接收页.bat，用系统浏览器打开 http://127.0.0.1:5177，
 *   页面地址留空走本地代理；手动直连家里网才填 ws://192.168.8.50:81。
 *
 * 编译（Arduino IDE）：
 *   开发板 ESP32S3 Dev Module / Flash 16MB / PSRAM OPI PSRAM /
 *   USB CDC On Boot Disabled / Upload Mode UART0 / Hardware CDC /
 *   Upload Speed 921600；插标 UART/COM 的 Type-C 口烧录。
 *
 * 关键约定：所有上行文本只走 emitLine()，WebSocket 帧必须自己补 "\n"。
 *   串口 println 自动补 \n，WS 广播函数不会；漏掉会造成“已连接但没事件”。
 */

#include <Arduino.h>
#include <WiFi.h>
#include <ESPmDNS.h>
#include <WebSocketsServer.h>

#define FW_VERSION       "1.1.0"
#define BUTTON_PIN       14
#define SERIAL_BAUD      115200
#define DEBOUNCE_MS      25
#define FRAME_MS         8
#define WS_PORT          81
#define HB_MS            1000

/* 家里 2.4G WiFi（STA） */
#define STA_SSID         "HUAWEI_C0F5"
#define STA_PASS         "wjj147258"
#define STA_IP           "192.168.8.50"   /* 仅用于日志/文档；代理配置必须一致 */
#define STA_GATEWAY      "192.168.8.1"
#define STA_SUBNET       "255.255.255.0"
#define STA_DNS          "192.168.8.1"
#define STA_WAIT_MS      15000            /* 首次连接等待，超时仍保留 AP */
#define STA_RETRY_MS     10000            /* 之后每隔多久重试一次 */

/* 回退 AP（开放热点） */
#define AP_SSID          "BUTTON-S3CAM"
#define AP_CHANNEL       1
#define AP_GATEWAY       "192.168.4.1"    /* 仅用于日志/文档 */
#define MDNS_HOST        "button-s3cam"

static bool     rawState      = false;
static bool     stableState   = false;
static bool     simulated     = false;
static uint32_t rawChangeAt   = 0;

static String   cmdBuf;
static bool     wifiReady     = false;
static bool     apMode        = false;
static bool     staLinked     = false;
static uint32_t staStartAt    = 0;
static uint32_t staNextTryAt  = 0;
static uint8_t  wsClients     = 0;
static uint32_t lastHbAt      = 0;

static bool     stRunning     = false;
static int      stIndex       = 0;
static uint32_t stNextAt      = 0;

WebSocketsServer webSocket(WS_PORT);

/* ===== 唯一上行出口：串口 + WebSocket 双写，两者都带 \n ===== */
void emitLine(const String &line) {
  Serial.println(line);
  if (wifiReady && wsClients > 0) {
    String frame = line + "\n";               /* WS 不会自动补，必须手拼 */
    webSocket.broadcastTXT(frame.c_str(), frame.length());
  }
}

void emitEvent(bool down) {
  emitLine(String(down ? "P1D" : "P1U"));
}

/* 连接 / 重连 / 复位后请求重报：只补发当前仍按住的通道 */
void reportAll(void) {
  emitLine(F("SYNC"));
  if (stableState) emitEvent(true);
}

void printHelp(void) {
  emitLine(F("--- STATUS ---"));
  emitLine(String("FW ") + FW_VERSION + " | baud " + String(SERIAL_BAUD));
  String wifi("WIFI  : ");
  if (staLinked) {
    wifi += "STA " + WiFi.localIP().toString() + " (" + String(STA_SSID) + ") ws://"
            + WiFi.localIP().toString() + ":" + String(WS_PORT);
  } else if (apMode) {
    wifi += "AP " + String(AP_SSID) + " | open | ws://" + WiFi.softAPIP().toString()
            + ":" + String(WS_PORT) + " | STA not linked";
  } else if (wifiReady) {
    wifi += String(STA_IP) + " ws://" + String(STA_IP) + ":" + String(WS_PORT);
  } else {
    wifi += "DOWN - serial only";
  }
  emitLine(wifi);
  emitLine(F("CMD   : ? status | R reset | S sync | T selftest"));
}

void resetAll(void) {
  simulated = false;
  if (stableState) {
    stableState = false;
    emitEvent(false);
  }
  rawState    = (digitalRead(BUTTON_PIN) == LOW);
  rawChangeAt = millis();
  stRunning   = false;
  emitLine(F("RESET OK"));
}

/* 自检：模拟一次按下+松开，现场无需真按开关即可验证双向链路 */
void tickSelfTest(uint32_t now) {
  if (!stRunning || now < stNextAt) return;
  if (stIndex == 0) {
    simulated = true;
    stIndex = 1;
  } else if (stIndex == 1) {
    simulated = false;
    stIndex = 2;
  } else {
    stRunning = false;
    emitLine(F("SELFTEST DONE"));
    return;
  }
  stNextAt = now + 300;
}

void handleCommand(String cmd) {
  cmd.trim();
  cmd.toUpperCase();
  if (cmd.length() == 0) return;
  if      (cmd == "?") printHelp();
  else if (cmd == "R") resetAll();
  else if (cmd == "S") reportAll();
  else if (cmd == "T") {
    if (stRunning) { emitLine(F("SELFTEST BUSY")); return; }
    resetAll();
    stRunning = true;
    stIndex   = 0;
    stNextAt  = millis();
    emitLine(F("SELFTEST START"));
  }
  else emitLine(String("ERR unknown cmd: ") + cmd);
}

void readCommands(void) {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c == '\n') { handleCommand(cmdBuf); cmdBuf = ""; }
    else if (cmdBuf.length() < 16) cmdBuf += c;
  }
}

/* WS 下发命令与串口共用 handleCommand；遇 \n 或帧结束都执行 */
void handleWsText(uint8_t *payload, size_t length) {
  String text;
  for (size_t i = 0; i < length; i++) {
    char c = (char)payload[i];
    if (c == '\r') continue;
    if (c == '\n') { handleCommand(text); text = ""; }
    else if (text.length() < 16) text += c;
  }
  if (text.length()) handleCommand(text);
}

void wsEvent(uint8_t num, WStype_t type, uint8_t *payload, size_t length) {
  switch (type) {
    case WStype_CONNECTED:
      wsClients++;
      Serial.printf("WS CLIENT %u CONNECTED\n", num);
      emitLine(F("WS READY"));
      reportAll();                       /* 新客户端立刻拿到当前状态 */
      break;
    case WStype_DISCONNECTED:
      if (wsClients > 0) wsClients--;
      Serial.printf("WS CLIENT %u DISCONNECTED\n", num);
      break;
    case WStype_TEXT:
      handleWsText(payload, length);
      break;
    default:
      break;
  }
}

void startCommonServices(void) {
  webSocket.begin();
  webSocket.onEvent(wsEvent);
  Serial.printf("WS LISTEN :%d\n", WS_PORT);
}

void startMdns(void) {
  if (MDNS.begin(MDNS_HOST)) {
    MDNS.addService("button", "tcp", WS_PORT);
    Serial.printf("MDNS OK %s.local\n", MDNS_HOST);
  } else {
    Serial.println(F("MDNS FAILED - use 192.168.8.50 in web page"));
  }
}

/* AP+STA：AP 先起作回退；STA 用静态 IP 连家里 WiFi，失败不阻塞启动 */
void startWifi(void) {
  WiFi.disconnect(true);
  WiFi.mode(WIFI_AP_STA);

  /* 1) 开放 AP：passphrase 传 NULL -> Arduino core 不设 authmode */
  bool okAp = WiFi.softAP(AP_SSID, NULL, AP_CHANNEL, 0, 4);
  apMode = okAp;
  if (okAp) {
    Serial.printf("AP READY %s %s ws://%s:%d\n",
                  AP_SSID,
                  WiFi.softAPIP().toString().c_str(),
                  WiFi.softAPIP().toString().c_str(),
                  WS_PORT);
  } else {
    Serial.println(F("AP FAILED"));
  }

  /* 2) STA 静态 IP + 连接家里 WiFi（config 必须在 begin 之前） */
  IPAddress staIp(192, 168, 8, 50);
  IPAddress gateway(192, 168, 8, 1);
  IPAddress subnet(255, 255, 255, 0);
  IPAddress dns(192, 168, 8, 1);
  WiFi.config(staIp, gateway, subnet, dns);
  WiFi.setHostname(MDNS_HOST);
  WiFi.begin(STA_SSID, STA_PASS);
  staStartAt   = millis();
  staNextTryAt = 0;
  staLinked    = false;
  Serial.printf("STA CONNECTING %s -> %s:%d\n", STA_SSID, STA_IP, WS_PORT);

  /* AP 起来就有 WS 服务；STA 连上后同一端口两个接口都可访问 */
  wifiReady = okAp;
  startCommonServices();   /* 即使 AP 失败也起服务，保证不会退化成“热点有了没数据” */
  if (okAp) startMdns();
}

/* 非阻塞检测 STA 状态：首次超时后定期重连，日志只在状态变化时打印 */
void pollSta(uint32_t now) {
  bool linked = (WiFi.status() == WL_CONNECTED);
  if (linked) {
    if (!staLinked) {
      staLinked = true;
      wifiReady = true;
      Serial.printf("STA READY %s %s ws://%s:%d\n",
                    STA_SSID,
                    WiFi.localIP().toString().c_str(),
                    WiFi.localIP().toString().c_str(),
                    WS_PORT);
    }
    return;
  }

  if (staLinked) {
    staLinked = false;
    Serial.println(F("STA LOST - AP fallback still active"));
  }
  if ((now - staStartAt) >= STA_WAIT_MS && now >= staNextTryAt) {
    staNextTryAt = now + STA_RETRY_MS;
    Serial.println(F("STA RETRY"));
    WiFi.begin(STA_SSID, STA_PASS);       /* 比 reconnect() 在未连上时更可靠 */
  }
}

void scanButton(uint32_t now) {
  bool pressed = (digitalRead(BUTTON_PIN) == LOW) || simulated;
  if (pressed != rawState) {
    rawState    = pressed;
    rawChangeAt = now;
  } else if (pressed != stableState && (now - rawChangeAt) >= DEBOUNCE_MS) {
    stableState = pressed;
    emitEvent(pressed);
  }
}

void setup() {
  Serial.begin(SERIAL_BAUD);
  delay(200);

  pinMode(BUTTON_PIN, INPUT_PULLUP);
  rawState    = (digitalRead(BUTTON_PIN) == LOW);
  stableState = false;
  rawChangeAt = millis();

  Serial.printf("BUTTON READY %s gpio=%d cmd:?\n", FW_VERSION, BUTTON_PIN);
  startWifi();
  Serial.printf("TIP: short GPIO%d to GND, or send T via Serial/WS. Page URL: ws://%s:%d\n",
                BUTTON_PIN, STA_IP, WS_PORT);
}

void loop() {
  uint32_t now = millis();
  readCommands();
  tickSelfTest(now);
  scanButton(now);
  pollSta(now);
  if (wifiReady) {
    webSocket.loop();
    if ((now - lastHbAt) >= HB_MS) {
      lastHbAt = now;
      if (wsClients > 0) emitLine(F("HB"));   /* 网页 3s 收不到帧就释放状态并重连 */
    }
  }
  delay(FRAME_MS);
}
