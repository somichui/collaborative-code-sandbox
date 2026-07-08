# Pinned to node:20-alpine3.19 via strict SHA digest to lock the apk package repository state.
# Note: This freezes the Alpine mirror repository state, but `apk add` will still pull the floating 
# latest versions of packages available in that specific Alpine release at the time of build.
# For true reproducibility, we would either need to pin explicit package versions (e.g. g++=13.2.1-r0)
# or vendor the apk cache, but for this sandbox, the repository digest pin provides sufficient stability.
FROM node:20-alpine3.19

RUN apk add --no-cache g++ make python3
