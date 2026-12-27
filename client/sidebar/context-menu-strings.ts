import { defineTranslations } from "@getpaseo/plugin/client";
import { ruContextMenu as ru } from "../ru-strings";

const en = { more: "More actions", back: "Back" };
const zhCN: typeof en = { more: "更多操作", back: "返回" };
const ko: typeof en = { more: "추가 작업", back: "뒤로" };

export const contextMenuText = defineTranslations({ resources: { en, "zh-CN": zhCN, zh: zhCN, ko, ru } });
