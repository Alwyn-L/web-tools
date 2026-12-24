# CARD 交易接口 V2 加密联调文档（POS 终端）

## 1. 文档说明

本文档用于 POS 终端联调以下三个接口的 V2 字段级加密传参：

| 接口 | 方法 | 开发环境示例地址（以实际环境为准） | Content-Type |
|---|---|---|---|
| 报文解析 | POST | `https://mms.topwisesz.com/topwise-api/mms/terminal/api/parse/transaction` | `application/json` |
| 报文解析并获取小票 | POST | `https://testmms.topwisesz.com/topwise-api/mms/terminal/api/parse/transaction/receipt` | `application/json` |
| 文件批量解析 | POST | `https://testmms.topwisesz.com/topwise-api/mms/terminal/api/parse/file` | `multipart/form-data` |

> 说明：以上地址沿用联调提供的示例环境地址；测试/生产环境域名、路径前缀以实际部署为准，接口路径本身分别为：
> `/mms/terminal/api/parse/transaction`、`/mms/terminal/api/parse/transaction/receipt`、`/mms/terminal/api/parse/file`。

### 1.1 加密原则

1. **只加密 CARD 项的 `msg` 字段**：
   - `messageData[]` 中 `type="CARD"` 的元素，其 `msg` 为 AES-GCM 或 3DES-CBC 加密后的 Base64 密文；
   - `type="QR"` 元素的 `msg` 保持明文，不加密；
   - 其他所有字段全部明文传输，不做加密，包括：
     - 顶层：`deviceNo`、`timestamp`、`templateType`、`uploadMode`、`schemaVersion`、`encryptFlag`、`encryptAlg`、`keyVersion`、`nonce`、`sign`
     - 消息项：`type`、`referenceCode`、`responseCode`、`responseReason`、`transactionDate`、`iv`、`params`、`prints`
2. **响应报文不加密**：服务端处理完成后按原有业务响应结构返回明文 JSON，不需要 POS 解密响应体。
3. **只有加密模式才需要密钥、`iv`、`nonce`、`sign`**：
   - 旧协议（不传 `schemaVersion` 或 `schemaVersion="1"`）或 V2 明文模式（`schemaVersion="2"` 且 `encryptFlag="0"`/空）不需要这些字段。
4. **报文解析逻辑不变**：服务端在进入原有报文解析前还原 CARD `msg` 明文，因此 POS 加密前的明文 `msg` 格式必须与原有接口完全一致（示例中的 ISO8583 字符串原样转为 UTF-8 字节加密，不要先转成二进制）。

---

## 2. 联调前置：密钥包与客户端派生

### 2.1 服务端下发给 POS 的密钥包

POS 需要从服务端安全获取（或产线注入）以下字段：

| 字段 | 说明 |
|---|---|
| `customerAccountId` | 客户账号标识，即 `UserInfo.userId` 的十进制字符串 |
| `algorithm` | `AES` 或 `3DES` |
| `keyVersion` | 账号密钥版本号，如 `1` |
| `keyBase64` 或 `keyHex` | 账号密钥：AES 为 32 字节，3DES 为 24 字节 |
| `kcv` | 6 位大写十六进制，用于校验本地保存的密钥是否正确 |

注意：

- `KEK`、`KDK` 永不发给 POS；
- `customerAccountId` 不在每次业务请求体中传递，只在 POS 本地用于构造 AES-GCM AAD；
- 同一客户账号下的所有设备共享同一套账号密钥，不同账号密钥不同。

### 2.2 POS 本地派生 `macKey`

服务端和 POS 使用相同规则：

```
macKey = HMAC-SHA256(key = keyBytes, data = "MMS-MAC-V1" 的 UTF-8 字节)
```

- `keyBytes` 是 `keyBase64` Base64 解码后的原始密钥字节；
- `macKey` 为 32 字节，用于计算请求 `sign`；
- POS 无需从服务端接收 `macKey`。

### 2.3 KCV 校验

启动或更新密钥后，POS 用本地密钥计算 KCV，与密钥包中的 `kcv` 比对，一致后才允许发起加密请求。KCV 规则：

- AES / 3DES：使用密钥对一个全 0 数据块做 ECB 加密，取结果前 3 字节转大写十六进制（6 位）。

### 2.4 测试密钥示例（仅限联调）

若联调环境使用下方测试密钥，请确保设备 `deviceNo` 在服务端确实归属 `customerAccountId=2213`：

```json
{
  "customerAccountId": "2213",
  "algorithm": "AES",
  "keyVersion": 1,
  "kcv": "3371F9",
  "keyBase64": "3bQfdaO2qSJaNWNRA7TpRDvMOiRXAsnJ68zbDidkee8=",
  "macKey": "vQnqjpwNl9w8ma0JA0piu66xrLmcD7QOjzQ5ncGROVk="
}
```

> 说明：`macKey` 可由 `keyBase64` 按 2.2 节规则自行派生，上表列出仅用于联调核验。

---

## 3. 协议模式识别

| `schemaVersion` | `encryptFlag` | 含义 | 是否需要密钥/加密字段 |
|---|---|---|---|
| 不传或 `"1"` | 任意 | 旧版明文协议 | 否 |
| `"2"` | 空或 `"0"` | V2 明文模式 | 否 |
| `"2"` | `"1"` | V2 字段级加密模式 | 是 |
| 其他值 | 任意 | 服务端返回 `40121` | - |

本文档以下内容均针对 **`schemaVersion="2"` + `encryptFlag="1"`** 的 V2 加密模式。

---

## 4. JSON 接口公共规范

适用接口：

- `POST .../api/parse/transaction`
- `POST .../api/parse/transaction/receipt`

### 4.1 顶层字段

| 字段 | 类型 | 必填 | 说明 |
|---|---|---|---|
| `schemaVersion` | String | 是 | 固定 `"2"` |
| `encryptFlag` | String | 是 | 固定 `"1"` 表示加密 |
| `encryptAlg` | String | 是 | `"AES"` 或 `"3DES"` |
| `keyVersion` | Integer | 是 | 密钥版本号，必须与密钥包一致，且 > 0 |
| `nonce` | String | 是 | 防重放随机因子，建议 16 字节随机数转 32 位十六进制；**每次请求必须唯一** |
| `sign` | String | 是 | HMAC-SHA256 签名的 Base64（无换行） |
| `deviceNo` | String | 是 | 设备 SN，必须存在于服务端 `DeviceInfo.deviceId` |
| `timestamp` | Long | 是 | 请求毫秒时间戳，允许与服务器时间偏差 ±5 分钟；建议 JSON 传数字 |
| `templateType` | String | 是 | 报文模板，如 `"KHR"` |
| `uploadMode` | String | 是 | 上送模式，如 `"S1"`/`"S2"`/`"S3"` |
| `messageData` | Array | 是 | 交易项列表，不能为空；加密模式下至少包含一个 `type="CARD"` 项 |

### 4.2 `messageData` 消息项字段

| 字段 | 类型 | 说明 |
|---|---|---|
| `type` | String | `"CARD"` 或 `"QR"` |
| `referenceCode` | String | 参考号，明文 |
| `responseCode` | String | 交易状态码，明文 |
| `responseReason` | String | 交易结果描述，明文（**不参与签名**） |
| `transactionDate` | String | 交易日期时间，明文 |
| `iv` | String | **CARD 项必填**；本次加密随机 IV 的 Base64：AES-GCM 为 12 字节，3DES 为 8 字节。同一请求内不同 CARD 项不能重复 |
| `msg` | String | CARD 项为密文 Base64；QR 项为明文 JSON 字符串 |
| `params` | Object | 自定义字段，明文（不参与签名） |
| `prints` | Array | 小票打印内容，明文（不参与签名） |

### 4.3 加密算法参数

#### AES-GCM（推荐）

- 算法：`AES/GCM/NoPadding`
- 密钥长度：32 字节（AES-256）
- IV：每次随机生成 12 字节
- Tag：128 bit（16 字节）
- 密文格式：`ciphertext || tag`（Java `Cipher.doFinal` 默认返回形式）
- AAD（UTF-8）：

```
{customerAccountId}|{deviceNo}|{timestamp}|{nonce}|{keyVersion}
```

- `msg` = Base64(密文+Tag)

> 注意：JSON 接口 AAD 中用的是 `deviceNo`；文件接口 AAD 中用 Header 的 `deviceId`（两者值相同）。

#### 3DES-CBC（存量兼容）

- 算法：`DESede/CBC/PKCS5Padding`
- 密钥长度：24 字节
- IV：每次随机生成 8 字节
- 不使用 AAD
- `msg` = Base64(密文)
- 3DES 无内置完整性认证，**必须**同时发送合法 `sign`。

### 4.4 一次完整加密流程（POS 侧）

1. 准备明文业务请求（例如原 JSON）；
2. 生成唯一 `nonce`、当前毫秒 `timestamp`；
3. 对每个 `type="CARD"` 的 `messageData` 项：
   - 生成随机 IV；
   - 按 4.3 算法使用账号密钥加密 `msg` 原文明文字符串；
   - 将 IV、密文 Base64 写回 `iv`、`msg`；
4. 生成 `sign`：
   - 用 `keyBase64` 解码得到 `keyBytes`；
   - 派生 `macKey`；
   - 按第 5 节规则拼接 canonical 字符串；
   - 计算 `sign = Base64(HMAC-SHA256(macKey, canonical UTF-8))`；
5. 发送请求，`responseReason`、`params`、`prints` 等保持明文原值，不要修改去除。

---

## 5. `sign` 与待签名串 canonical（核心）

### 5.1 `macKey` 派生

```
keyBytes = Base64Decode(keyBase64)
macKey   = HMAC-SHA256(keyBytes, UTF8("MMS-MAC-V1"))
```

### 5.2 JSON 接口待签名串

**必须严格按以下字段顺序拼接，不能调整字段位置。**

顶层部分（9 个字段，以 `|` 连接）：

```
schemaVersion|deviceNo|templateType|uploadMode|timestamp|encryptFlag|encryptAlg|keyVersion|nonce
```

然后追加一个 `|`，再拼接每个 `messageData` 元素摘要：

```
type,referenceCode,responseCode,transactionDate,iv,msg
```

- 元素内部字段以英文逗号 `,` 连接；
- 多个 `messageData` 元素之间以英文分号 `;` 连接；
- 元素顺序与请求 JSON 中 `messageData` 数组顺序一致；
- 每个字段缺失或为 `null` 时按**空字符串**拼接；
- `responseReason`、`params`、`prints` **不参与**签名；
- `msg` 参与签名的是**密文 Base64**，不是明文；
- QR 项也参与签名，其 `iv` 为空字符串，格式如：
  ```
  QR,REF0002,00,20261223103010,,{"mti":"0200",...}
  ```
- 拼接过程不做 URL 编码、不做 JSON 转义（直接使用字符串原值，注意字段值不要包含分隔符 `|`、`,`、`;`）。

**完整拼接公式（伪代码）：**

```text
canonical =
  schemaVersion + "|" +
  deviceNo + "|" +
  templateType + "|" +
  uploadMode + "|" +
  timestamp + "|" +
  encryptFlag + "|" +
  encryptAlg + "|" +
  keyVersion + "|" +
  nonce + "|" +
  join(";", items.map(item =>
      [item.type, item.referenceCode, item.responseCode,
       item.transactionDate, item.iv, item.msg]
      .map(v => v == null ? "" : v).join(",")
  ))
```

**单 CARD 项示例（尖括号内容为实际值）：**

```text
2|P653200085205|KHR|S2|1778755484938|1|AES|1|<nonce>|CARD,022037022039,00,20260511182456,<ivBase64>,<msgCipherBase64>
```

> 注意：上面示例中 `timestamp` 是数字转十进制字符串，`keyVersion` 也是数字转字符串；不能带空格、引号或换行。

**多消息项示例（CARD + QR）：**

```text
2|POS202600000123|KHR|S1|1798011082361|1|AES|1|<nonce>|CARD,REF1,00,20261222103000,<iv1>,<cardCipher>;QR,REF2,00,20261222103100,,{"mti":"0200","amount":"5.00"}
```

### 5.3 签名计算

```
sign = Base64(HMAC-SHA256(macKey, canonical 的 UTF-8 字节))
```

- `sign` 无换行、无多余空格；
- 任何参与签名的字段变化（包括 `msg` 密文、`iv`、`nonce`、`timestamp`、`deviceNo`、`referenceCode` 等）都必须重新计算 `sign`；
- 服务端先验签再解密，签名不通过返回 `40107 SIGN_INVALID`。

### 5.4 文件接口待签名串

文件接口使用 Header 元数据 + 上传文件摘要，顺序**固定为**：

```
deviceId|timestamp|templateType|uploadMode|schemaVersion|encryptFlag|encryptAlg|keyVersion|nonce|sha256File
```

其中：

- `deviceId`：Header 中的设备号（对应 JSON 请求体中的 `deviceNo`）；
- `sha256File`：**上传文件原始字节**的 SHA-256 摘要，64 位**小写**十六进制字符串；
- 文件内容如有空白、换行、缩进，都会影响 `sha256File`，必须按最终上传的精确字节计算；
- `sign = Base64(HMAC-SHA256(macKey, canonical UTF-8))`。

示例：

```text
POS202600000123|1798011082361|KHR|S1|2|1|AES|1|<nonce>|c557a188c5a8a596231f513d226f0d43a668c1d553557541c0321e5187bd8b35
```

### 5.5 Java 参考实现（POS 侧加密 + 签名）

```java
import javax.crypto.Cipher;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.security.SecureRandom;

public class PosV2CryptoExample {

    /** 派生 macKey：HMAC-SHA256(keyBytes, "MMS-MAC-V1") */
    static byte[] deriveMacKey(byte[] keyBytes) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(keyBytes, "HmacSHA256"));
        return mac.doFinal("MMS-MAC-V1".getBytes(StandardCharsets.UTF_8));
    }

    /** AES-GCM 加密，返回 Base64(ciphertext || 16字节tag) */
    static String aesGcmEncrypt(byte[] key, byte[] iv, byte[] aad, String plaintext) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"),
                new GCMParameterSpec(128, iv));
        cipher.updateAAD(aad);
        byte[] ciphertext = cipher.doFinal(plaintext.getBytes(StandardCharsets.UTF_8));
        return Base64.getEncoder().encodeToString(ciphertext);
    }

    /** 计算 JSON 接口 sign（只有 CARD 项时示例） */
    static String buildJsonSign(byte[] macKey, String canonical) throws Exception {
        Mac mac = Mac.getInstance("HmacSHA256");
        mac.init(new SecretKeySpec(macKey, "HmacSHA256"));
        return Base64.getEncoder().encodeToString(
                mac.doFinal(canonical.getBytes(StandardCharsets.UTF_8)));
    }

    public static void main(String[] args) throws Exception {
        // 示例：账号 2213、设备 P653200085205、AES v1
        String customerAccountId = "2213";
        String deviceNo = "P653200085205";
        int keyVersion = 1;
        byte[] key = Base64.getDecoder().decode("3bQfdaO2qSJaNWNRA7TpRDvMOiRXAsnJ68zbDidkee8=");
        byte[] macKey = deriveMacKey(key);

        long timestamp = System.currentTimeMillis();
        String nonce = "随机32位hex";
        String templateType = "KHR";
        String uploadMode = "S2";
        String referenceCode = "022037022039";
        String responseCode = "00";
        String transactionDate = "20260511182456";
        String plaintextMsg = "原始ISO8583报文";

        // IV 每次随机 12 字节；AES-GCM AAD 固定公式
        byte[] iv = new byte[12];
        new SecureRandom().nextBytes(iv);
        String ivBase64 = Base64.getEncoder().encodeToString(iv);
        String aad = customerAccountId + "|" + deviceNo + "|" + timestamp
                + "|" + nonce + "|" + keyVersion;
        String msgCipher = aesGcmEncrypt(key, iv, aad.getBytes(StandardCharsets.UTF_8), plaintextMsg);

        // 严格按固定顺序拼接 canonical
        String canonical = "2|" + deviceNo + "|" + templateType + "|" + uploadMode
                + "|" + timestamp + "|1|AES|" + keyVersion + "|" + nonce + "|"
                + "CARD," + referenceCode + "," + responseCode + "," + transactionDate
                + "," + ivBase64 + "," + msgCipher;
        String sign = buildJsonSign(macKey, canonical);

        System.out.println("iv=" + ivBase64);
        System.out.println("msg=" + msgCipher);
        System.out.println("sign=" + sign);
    }
}
```

---

## 6. 接口一：报文解析 `/api/parse/transaction`

### 6.1 请求地址

```text
POST https://mms.topwisesz.com/topwise-api/mms/terminal/api/parse/transaction
Content-Type: application/json
```

### 6.2 加密前明文示例（原接口兼容格式）

```json
{
  "deviceNo": "P653200085205",
  "timestamp": 1778755484938,
  "templateType": "KHR",
  "uploadMode": "S2",
  "messageData": [
    {
      "referenceCode": "022037022039",
      "responseCode": "00",
      "responseReason": "TRANSACTION SUCCESSFUL",
      "transactionDate": "20260511182456",
      "type": "CARD",
      "msg": "0109700076000002007020058020C082041662109468880600080000000000000250000000110071007600376210946888060008D30102010000000000000030373437303030313130303433383737202020202020200840017282027C008408A000000333010102950500000000009A032605149C01005F2A0208405F3401019F02060000000250009F03060000000000009F101307010103A00000010A010000000000AC95B0299F1A0201169F2608EAA7851CB7A2BA529F3303E0F8C89F34030203009F3501229F360204279F3704A02BD2F59F1E0830303030383238349F090200309F4104000000119F2701809F5301529F631038303130303030300080B000000000000003000004",
      "params": {
        "AddressLine1": "Pilot Release 123456666667898765432",
        "AddressLine2": "QA Testing",
        "AddressLine3": "YGN",
        "AddressLine4": "",
        "AddressLine5": "",
        "TransactionCardName": "MASTER DEBIT",
        "EntryType": "CHIP",
        "AppCode": "123789",
        "CardType": "ACLEDA MC DEBIT",
        "batchNum": "000023",
        "CvmResult": "No Pin Required, No signature Required",
        "CardHolderName": "",
        "VersionName": "TOPWISEACLCAM V1.3.7",
        "TVR": "0000048800",
        "TSI": "E800",
        "orgAmount": "000002500000",
        "tipAmount": "000000030000"
      }
    }
  ]
}
```

### 6.3 V2 AES 加密请求示例

> 尖括号 `<...>` 为需要 POS 按算法计算的值，不能原样发送；`timestamp` 示例旧值仅用于展示结构，联调请替换为当前毫秒时间戳。

```json
{
  "schemaVersion": "2",
  "encryptFlag": "1",
  "encryptAlg": "AES",
  "keyVersion": 1,
  "nonce": "<每次请求唯一的随机串，建议32位hex>",
  "sign": "<Base64(HMAC-SHA256(macKey, canonical))>",
  "deviceNo": "P653200085205",
  "timestamp": 1778755484938,
  "templateType": "KHR",
  "uploadMode": "S2",
  "messageData": [
    {
      "referenceCode": "022037022039",
      "responseCode": "00",
      "responseReason": "TRANSACTION SUCCESSFUL",
      "transactionDate": "20260511182456",
      "type": "CARD",
      "iv": "<Base64(12字节随机IV)>",
      "msg": "<Base64(AES-GCM密文，密文末尾带16字节Tag)>",
      "params": {
        "AddressLine1": "Pilot Release 123456666667898765432",
        "AddressLine2": "QA Testing",
        "AddressLine3": "YGN",
        "AddressLine4": "",
        "AddressLine5": "",
        "TransactionCardName": "MASTER DEBIT",
        "EntryType": "CHIP",
        "AppCode": "123789",
        "CardType": "ACLEDA MC DEBIT",
        "batchNum": "000023",
        "CvmResult": "No Pin Required, No signature Required",
        "CardHolderName": "",
        "VersionName": "TOPWISEACLCAM V1.3.7",
        "TVR": "0000048800",
        "TSI": "E800",
        "orgAmount": "000002500000",
        "tipAmount": "000000030000"
      }
    }
  ]
}
```

字段注释：

- `schemaVersion/encryptFlag/encryptAlg/keyVersion/nonce/sign/iv` 为 V2 新增协议字段，全部明文；
- `msg` 加密对象是 6.2 节中的原始 ISO8583 明文字符串，UTF-8 字节直接加密，不要做 hex 解码；
- `params`、`responseReason`、`referenceCode`、`responseCode`、`transactionDate` 原样明文；
- `iv` 与 `nonce` 每次请求重新生成，禁止复用。

---

## 7. 接口二：解析并获取小票 `/api/parse/transaction/receipt`

### 7.1 请求地址

```text
POST https://testmms.topwisesz.com/topwise-api/mms/terminal/api/parse/transaction/receipt
Content-Type: application/json
```

### 7.2 请求字段说明

在接口一字段基础上，`ParseReceiptParamVO` 还允许顶层字段：

| 字段 | 说明 |
|---|---|
| `type` | `CARD` / `QR`，可选；不传时由解密后的 `messageData` 解析结果设置 |
| `voucherNumber` | 凭证号，可选；服务端从 `messageData` 解析结果覆盖设置 |
| `transactionTime` | 交易时间，可选；服务端从 `messageData` 解析结果设置 |
| `merchantTid` | 商户终端号，可选；服务端从小票解析结果设置 |
| `merchantMid` | 商户号，可选；服务端从小票解析结果设置 |

> 这些字段为明文，不参与 `sign` canonical；小票定位字段主要来自 `messageData` 内解密后的报文。若联调成功 JSON 但返回查不到小票，请确认 `deviceNo`、`transactionDate` 等业务数据与已入库交易匹配。

### 7.3 明文示例（原有格式）

```json
{
  "deviceNo": "P263600000450",
  "timestamp": 39750,
  "templateType": "KHR",
  "uploadMode": "S2",
  "messageData": [
    {
      "referenceCode": "022037022037",
      "responseCode": "00",
      "responseReason": "TRANSACTION SUCCESSFUL",
      "transactionDate": "20260710115735",
      "type": "CARD",
      "msg": "00d660003800000200703C06C02CC0120016622597000060895000000000000000780000001217381607242301051000100012376225970000608950D230120100602510999990303030303030303030303132303030303132393030303030303077616e676a696e6c69616e67202020224696F64EDA4ED2009457136225970000608950D23012010060251099999F5A0862259700006089509F1A0201049F03060000000000009F3303E0F8C89F34030203009F3501229F1E0800000000000000008408A0000003330101029F090200309F410400000012",
      "params": {
        "AddressLine1": "SIT Release",
        "AddressLine2": "",
        "AddressLine3": "",
        "AddressLine4": "",
        "AddressLine5": "",
        "TransactionCardName": "",
        "EntryType": "CHIP",
        "AppCode": "123456",
        "CardType": "",
        "BatchNum": "000036",
        "CvmResult": "No Pin Required, No signature Required",
        "CardHolderName": "MR.WENG FENG HUA",
        "VersionName": "TOPWISEACLCAM V1.3.6",
        "TVR": "0000000000",
        "TSI": "0000"
      }
    }
  ]
}
```

> 注意：示例中的 `timestamp: 39750` 明显不是当前毫秒时间戳；V2 加密模式服务端要求 `timestamp` 与服务器时间偏差 ≤5 分钟，联调时必须使用当前毫秒时间戳（例如 `System.currentTimeMillis()`）。

### 7.4 V2 AES 加密请求示例

```json
{
  "schemaVersion": "2",
  "encryptFlag": "1",
  "encryptAlg": "AES",
  "keyVersion": 1,
  "nonce": "<随机32位hex>",
  "sign": "<Base64(HMAC-SHA256)>",
  "deviceNo": "P263600000450",
  "timestamp": 1798011082361,
  "templateType": "KHR",
  "uploadMode": "S2",
  "messageData": [
    {
      "referenceCode": "022037022037",
      "responseCode": "00",
      "responseReason": "TRANSACTION SUCCESSFUL",
      "transactionDate": "20260710115735",
      "type": "CARD",
      "iv": "<Base64(12字节随机IV)>",
      "msg": "<Base64(AES-GCM密文)>",
      "params": {
        "AddressLine1": "SIT Release",
        "AddressLine2": "",
        "AddressLine3": "",
        "AddressLine4": "",
        "AddressLine5": "",
        "TransactionCardName": "",
        "EntryType": "CHIP",
        "AppCode": "123456",
        "CardType": "",
        "BatchNum": "000036",
        "CvmResult": "No Pin Required, No signature Required",
        "CardHolderName": "MR.WENG FENG HUA",
        "VersionName": "TOPWISEACLCAM V1.3.6",
        "TVR": "0000000000",
        "TSI": "0000"
      }
    }
  ]
}
```

> `timestamp` 同样必须替换为当前毫秒时间戳；`sign` 的 canonical 与接口一完全相同（顶层字段顺序 + messageData 每个元素 `type,referenceCode,responseCode,transactionDate,iv,msg`）。

### 7.5 响应示例（明文，无需解密）

```json
{
  "code": 200,
  "msg": "ok",
  "data": "https://.../transaction/image/<md5DeviceId>&fileName=Merchant_E-Receipt_20260511182456.jpg"
}
```

---

## 8. 接口三：文件批量解析 `/api/parse/file`

### 8.1 请求格式

```text
POST https://testmms.topwisesz.com/topwise-api/mms/terminal/api/parse/file
Content-Type: multipart/form-data; boundary=...
```

- Body：**form-data 文件字段**，文件字段名任意（服务端按 `getFileMap()` 遍历）；文件扩展名必须为 `.json` 或 `.log`；
- V2 加密模式下**只允许上传 1 个文件**，多个文件将返回 `40112 META_MISMATCH`；
- 文件内容要求是 **JSON 数组**，每个元素为一条 `messageData` 项；
- 加密模式下只有 CARD 项的 `msg` 加密；QR 项保持明文。

### 8.2 Header 字段（全部必填，名称大小写敏感）

| Header 名称 | 示例 | 说明 |
|---|---|---|
| `deviceId` | `POS202600000123` | 设备号，**注意这里是 `deviceId` 而不是 `deviceNo`** |
| `timestamp` | `1798011082361` | 当前毫秒时间戳字符串 |
| `templateType` | `KHR` | 模板类型 |
| `uploadMode` | `S1` | 上送模式 |
| `schemaVersion` | `2` | 固定 `2` |
| `encryptFlag` | `1` | 固定 `1` |
| `encryptAlg` | `AES` | `AES` / `3DES` |
| `keyVersion` | `1` | 密钥版本 |
| `nonce` | 随机串 | 每次请求唯一 |
| `sign` | Base64 | 按 5.4 节规则计算 |

> `Content-Type: multipart/form-data; boundary=...` 由客户端自动设置，不要手动丢失 boundary。

### 8.3 文件内容示例

原始文件示例（QR 保持明文，CARD `msg` 需加密）：

```json
[
  {
    "referenceCode": "F2197000055",
    "responseCode": "00",
    "responseReason": "TRANSACTION SUCCESSFUL",
    "transactionDate": "20260810164712",
    "type": "QR",
    "msg": "{\"amount\":\"0.01\",\"tradeNo\":\"000002\",\"mti\":\"020Q\",\"processingCode\":\"000000\",\"cardOrganization\":\"KHR-113\",\"currency\":\"840\",\"tid\":\"961329147\",\"mid\":\"85512467998\",\"voucherNumber\":\"000003\"}",
    "params": {
      "AddressLine1": "SIT Release",
      "AddressLine2": "Chak Angre Krom, MCH, PP.",
      "AddressLine3": "",
      "AddressLine4": "",
      "AddressLine5": "",
      "AMT_TID": "",
      "FOOTER_2": "*** CUSTOMER COPY ***",
      "FOOTER_3": "TOPWISEACLCAM V1.7.0",
      "DATE": "Aug 10, 2026 04:47 PM",
      "MERCHANT_ID": "85512467998",
      "TERMINAL_ID": "961329147",
      "TXN_TITLE": "QR Refund",
      "QR_TYPE": "WECHAT",
      "PAYMENT_TYPE": "NATIVE",
      "REF_NUM": "F2197000055",
      "TOTAL_AMT": "USD -0.01",
      "ACC_NAME": "WECHAT",
      "FOOTER_1": "THANK FOR USING ACLEDA SERVICE"
    }
  },
  {
    "referenceCode": "",
    "responseCode": "00",
    "responseReason": "TRANSACTION SUCCESSFUL",
    "transactionDate": "20260810172659",
    "type": "CARD",
    "msg": "0109700076000002007020058020C082041662109468880600080000000000000250000000110071007600376210946888060008D30102010000000000000030373437303030313130303433383737202020202020200840017282027C008408A000000333010102950500000000009A032605149C01005F2A0208405F3401019F02060000000250009F03060000000000009F101307010103A00000010A010000000000AC95B0299F1A0201169F2608EAA7851CB7A2BA529F3303E0F8C89F34030203009F3501229F360204279F3704A02BD2F59F1E0830303030383238349F090200309F4104000000119F2701809F5301529F631038303130303030300080B000000000000003000004",
    "params": {
      "AddressLine1": "SIT Release",
      "AddressLine2": "Chak Angre Krom, MCH, PP.",
      "AddressLine3": "",
      "AddressLine4": "",
      "AddressLine5": "",
      "TransactionCardName": "",
      "EntryType": "CHIP",
      "AppCode": "",
      "CardType": "",
      "BatchNum": "000002",
      "CvmResult": "No Pin Required, No signature Required",
      "CardHolderName": "",
      "VersionName": "TOPWISEACLCAM V1.7.0",
      "TVR": "",
      "TSI": ""
    }
  }
]
```

V2 加密后文件内容结构（CARD 项增加 `iv` 且 `msg` 为密文，QR 不变）：

```json
[
  {
    "referenceCode": "F2197000055",
    "responseCode": "00",
    "responseReason": "TRANSACTION SUCCESSFUL",
    "transactionDate": "20260810164712",
    "type": "QR",
    "msg": "{\"amount\":\"0.01\",\"tradeNo\":\"000002\",\"mti\":\"020Q\",\"processingCode\":\"000000\",\"cardOrganization\":\"KHR-113\",\"currency\":\"840\",\"tid\":\"961329147\",\"mid\":\"85512467998\",\"voucherNumber\":\"000003\"}",
    "params": { "...": "原样明文" }
  },
  {
    "referenceCode": "",
    "responseCode": "00",
    "responseReason": "TRANSACTION SUCCESSFUL",
    "transactionDate": "20260810172659",
    "type": "CARD",
    "iv": "<Base64(12字节随机IV)>",
    "msg": "<Base64(AES-GCM密文)>",
    "params": { "...": "原样明文" }
  }
]
```

### 8.4 文件接口计算步骤

1. 先把文件内所有 CARD 项的 `msg` 按 4.3 节加密，生成最终文件 JSON 数组；
2. 将最终 JSON 字符串以 UTF-8 编码保存为文件（注意不要额外添加 BOM、不要有未预期的换行差异）；
3. 计算该文件**精确字节**的 SHA-256 小写 hex，得到 `sha256File`；
4. 按 5.4 节顺序拼接 canonical 并计算 `sign`；
5. 设置 8.2 节全部 Header，上传文件。

> 文件接口的 AES-GCM AAD 使用 `{customerAccountId}|{deviceId}|{timestamp}|{nonce}|{keyVersion}`（这里的设备号取 Header 的 `deviceId`）。

### 8.5 响应示例（明文）

```json
{
  "code": 200,
  "msg": "2 record(s) succeeded, 0 record(s) failed.",
  "data": "https://.../transaction/image/<md5DeviceId>&fileName=Merchant_E-Receipt_20260810172659.jpg"
}
```

---

## 9. 响应与异常处理

### 9.1 成功响应

V2 加密请求的业务响应不做加密，保持原结构，例如：

```json
{
  "code": 200,
  "msg": "操作成功",
  "data": true
}
```

### 9.2 常见加密错误码

| 错误码 | 含义 | POS 处理建议 |
|---|---|---|
| 40101 | `encryptFlag` 非法 | 只允许 `"0"`/`"1"` |
| 40102 | 不支持的加密算法 | 检查 `encryptAlg` 是否为 `AES`/`3DES` |
| 40104 | 密钥版本不匹配 | 同步最新账号密钥包和 `keyVersion` |
| 40105 | 报文解密失败 | 检查密钥、IV、AAD、密文拼接/Tag、算法模式 |
| 40106 | IV 非法 | 检查 `iv` Base64、长度（AES 12 字节/3DES 8 字节）、同一请求内是否重复 |
| 40107 | 签名校验失败 | 检查 `macKey` 派生、canonical 字段顺序/分隔符、`msg` 是否用密文、`iv`/`nonce`/`timestamp` 是否一致 |
| 40108 | 时间戳过期/格式错误 | 校准终端时间，使用当前毫秒时间戳；偏差需 ≤5 分钟 |
| 40109 | nonce 重复/重放 | 每次请求重新生成唯一 `nonce` |
| 40111 | 密钥已吊销 | 联系服务端重新下发/同步密钥 |
| 40112 | 元数据不一致 | 文件接口检查是否只上传 1 个文件、Header 是否完整 |
| 40115 | 服务端密钥服务不可用/配置缺失 | 联系服务端检查 KEK 配置 |
| 40116 | 服务端密钥配置非法 | 联系服务端检查 KEK 长度/格式 |
| 40118 | 设备未绑定客户账号 | 检查 `deviceNo`/`deviceId` 是否在服务端存在且绑定到正确客户账号 |
| 40119 | 客户账号密钥不存在 | 联系服务端初始化账号密钥 |
| 40120 | CARD 报文结构非法 | 检查是否有 CARD 项、`msg` 非空、`messageData` 非空 |
| 40121 | 协议版本不支持 | `schemaVersion` 只能为 `"1"`/`"2"` |

### 9.3 重试规则

- 遇到网络超时或业务临时错误重试时，**必须重新生成** `timestamp`、`nonce`、`iv`、密文和 `sign`，不能复用上一请求的 `nonce`/`iv`；
- 遇到 `40104/40111` 应先同步账号密钥，更新 `keyVersion` 和密钥后再重试；
- 遇到 `40108` 先校准终端时间（NTP/服务器时间），再重新构造请求。

---

## 10. 联调自检清单

1. `deviceNo`/`deviceId` 在服务端 `DeviceInfo` 存在，且通过 `userName → UserInfo.userId` 反查得到的账号与密钥包 `customerAccountId` 一致；
2. POS 本地用 `keyBase64` 计算的 KCV 与密钥包 `kcv` 一致；
3. `timestamp` 为当前毫秒时间戳，偏差不超过 5 分钟；
4. `schemaVersion="2"`、`encryptFlag="1"`、`encryptAlg="AES"`、`keyVersion` 与密钥包一致；
5. 仅 CARD 项的 `msg` 为密文，其他字段明文未被改动；
6. AES-GCM 的 AAD 严格为 `customerAccountId|deviceNo|timestamp|nonce|keyVersion`（文件接口使用 `deviceId`）；
7. canonical 顶层字段顺序与 `messageData` 字段顺序与第 5 节完全一致；
8. `sign` 基于最终密文 `msg`、`iv`、`nonce`、`timestamp` 重新计算；
9. 文件接口先确定最终文件字节，再计算 `sha256File` 和 `sign`，且只上传一个 `.json`/`.log` 文件；
10. 多个 CARD 项时每个 CARD 项的 `iv` 均不同。

---

> 生成器中的测试密钥对应 `customerAccountId=2213`，实际联调请把常量替换为你们下发的账号密钥，确保 `deviceNo` 属于该账号。
