#line 1 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
/*
 * GOOUUU ESP32-S3-CAM V1.5 (ESP32-S3-N16R8) 微动开关 -> WiFi/WebSocket
 * 版本 1.0.0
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
 * 网络：softAP 自建开放热点 BUTTON-S3CAM，网关 192.168.4.1，WebSocket 端口 81。
 *   电脑连上热点后打开 web/index.html，地址填 ws://192.168.4.1:81。
 *   Windows 显示“无法访问 Internet”是 NCSI 探测失败的正常标签，不影响局域网。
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

#define FW_VERSION       "1.0.0"
#define BUTTON_PIN       14
#define SERIAL_BAUD      115200
#define DEBOUNCE_MS      25
#define FRAME_MS         8
#define WS_PORT          81
#define HB_MS            1000

#define AP_SSID          "BUTTON-S3CAM"
#define AP_CHANNEL       1
#define AP_GATEWAY       "192.168.4.1"   /* 仅用于日志/文档；网页默认地址必须一致 */
#define MDNS_HOST        "button-s3cam"

static bool     rawState      = false;
static bool     stableState   = false;
static bool     simulated     = false;
static uint32_t rawChangeAt   = 0;

static String   cmdBuf;
static bool     wifiReady     = false;
static bool     apMode        = false;
static uint8_t  wsClients     = 0;
static uint32_t lastHbAt      = 0;

static bool     stRunning     = false;
static int      stIndex       = 0;
static uint32_t stNextAt      = 0;

WebSocketsServer webSocket(WS_PORT);

/* ===== 唯一上行出口：串口 + WebSocket 双写，两者都带 \n ===== */
#line 64 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void emitLine(const String &line);
#line 72 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void emitEvent(bool down);
#line 77 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void reportAll(void);
#line 82 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void printHelp(void);
#line 99 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void resetAll(void);
#line 112 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void tickSelfTest(uint32_t now);
#line 128 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void handleCommand(String cmd);
#line 146 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void readCommands(void);
#line 156 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void handleWsText(uint8_t *payload, size_t length);
#line 167 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void wsEvent(uint8_t num, WStype_t type, uint8_t *payload, size_t length);
#line 187 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void startCommonServices(void);
#line 193 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void startMdns(void);
#line 203 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void startSoftAP(void);
#line 224 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void scanButton(uint32_t now);
#line 235 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void setup();
#line 250 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
void loop();
#line 64 "D:\\Trae_Code\\Project\\ESP32S3-Button-WiFi\\firmware\\button_wifi\\button_wifi.ino"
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
  if (apMode) {
    wifi += "AP " + String(AP_SSID) + " | open | ws://" + WiFi.softAPIP().toString()
            + ":" + String(WS_PORT);
  } else if (wifiReady) {
    wifi += "STA " + WiFi.localIP().toString() + " (ws://" + WiFi.localIP().toString()
            + ":" + String(WS_PORT) + ")";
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
    Serial.println(F("MDNS FAILED - use 192.168.4.1 in web page"));
  }
}

/* softAP：passphrase 传 NULL -> Arduino core 不设 authmode，即开放 AP */
void startSoftAP(void) {
  WiFi.disconnect(true);
  WiFi.mode(WIFI_AP);
  bool okAp = WiFi.softAP(AP_SSID, NULL, AP_CHANNEL, 0, 4);
  if (okAp) {
    wifiReady = true;
    apMode    = true;
    Serial.printf("AP READY %s %s ws://%s:%d\n",
                  AP_SSID,
                  WiFi.softAPIP().toString().c_str(),
                  WiFi.softAPIP().toString().c_str(),
                  WS_PORT);
    startMdns();
  } else {
    wifiReady = false;
    apMode    = false;
    Serial.println(F("AP FAILED - serial only"));
  }
  startCommonServices();   /* 即使 AP 失败也起服务，保证不会退化成“热点有了没数据” */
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
  startSoftAP();
  Serial.printf("TIP: short GPIO%d to GND, or send T via Serial/WS. Page URL: ws://%s:%d\n",
                BUTTON_PIN, AP_GATEWAY, WS_PORT);
}

void loop() {
  uint32_t now = millis();
  readCommands();
  tickSelfTest(now);
  scanButton(now);
  if (wifiReady) {
    webSocket.loop();
    if ((now - lastHbAt) >= HB_MS) {
      lastHbAt = now;
      if (wsClients > 0) emitLine(F("HB"));   /* 网页 3s 收不到帧就释放状态并重连 */
    }
  }
  delay(FRAME_MS);
}

