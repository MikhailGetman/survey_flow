#!/bin/bash

GREEN='\033[0;32m'
RED='\033[0;31m'
BLUE='\033[0;34m'
NC='\033[0m'

echo -e "${BLUE}========================================${NC}"
echo -e "${BLUE}   ЗАПУСК ТЕСТОВ БЭКЕНДА (Jest)         ${NC}"
echo -e "${BLUE}========================================${NC}"
cd backend || { echo -e "${RED}Ошибка: папка backend не найдена${NC}"; exit 1; }
npm test
BACKEND_STATUS=$?
cd ..

echo -e "\n${BLUE}========================================${NC}"
echo -e "${BLUE}   ЗАПУСК ТЕСТОВ ФРОНТЕНДА (Vitest)     ${NC}"
echo -e "${BLUE}========================================${NC}"
cd frontend || { echo -e "${RED}Ошибка: папка frontend не найдена${NC}"; exit 1; }
npm run test:unit
FRONTEND_STATUS=$?
cd ..

echo -e "\n${BLUE}========================================${NC}"
echo -e "${BLUE}                ИТОГИ                   ${NC}"
echo -e "${BLUE}========================================${NC}"

if [ $BACKEND_STATUS -eq 0 ] && [ $FRONTEND_STATUS -eq 0 ]; then
    echo -e "${GREEN}✅ ВСЕ ТЕСТЫ ПРОЙДЕНЫ УСПЕШНО!${NC}"
    exit 0
else
    if [ $BACKEND_STATUS -ne 0 ]; then
        echo -e "${RED}❌ Ошибки в тестах БЭКЕНДА.${NC}"
    fi
    if [ $FRONTEND_STATUS -ne 0 ]; then
        echo -e "${RED}❌ Ошибки в тестах ФРОНТЕНДА.${NC}"
    fi
    exit 1
fi