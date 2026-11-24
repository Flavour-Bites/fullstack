export const SAFE_ORDER_USER_SELECT = {
  id: true,
  name: true,
  role: true,
  telegramId: true,
  telegramUsername: true,
  telegramPhone: true,
  telegramPhoto: true,
  notifyViaTelegram: true,
  dietaryPreferences: true,
  language: true,
  createdAt: true,
} as const;

export const ORDER_SAFE_INCLUDE = {
  user: {
    select: SAFE_ORDER_USER_SELECT,
  },
} as const;

export const ORDER_STATUS_EVENT_INCLUDE = {
  changedBy: {
    select: {
      id: true,
      name: true,
      role: true,
      telegramUsername: true,
    },
  },
} as const;

