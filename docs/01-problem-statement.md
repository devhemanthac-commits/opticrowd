# OptiCrowd — Product Motivation & Problem Space

**Project Name:** OptiCrowd · **Team:** Team ACE (`EVNFTB`)

## The Problem

Synchronized crowd light shows transform concerts, college festivals, and stadium celebrations—yet traditional solutions rely on **$100K+ disposable RF LED wristbands** (creating massive plastic and battery e-waste), GPS mobile apps (which fail indoors and suffer 5–10 meter outdoor drift), or fixed stadium seat lookups (which break down completely in standing crowds and open plazas). Venues and live-event producers need a zero-hardware platform that maps crowd locations accurately and renders audience phones into a true 2D pixel canvas.

## Why OptiCrowd Stands Apart

- **Zero-Hardware Adoption:** Attendees join in seconds via QR code, event code, or verified OptiCrowd account—turning existing smartphones into high-brightness spatial pixels with zero custom hardware logistics.
- **High-Precision Optical & Inertial Positioning:** Optical `DICT_4X4_50` ArUco camera registration locks phones to normalized stage coordinates, while on-device IMU step tracking keeps moving attendees synchronized in real time on the organizer mini-map.
- **Cloud-Scale Deterministic Sync:** Instead of streaming per-frame video over saturated venue networks, compact `< 2 KB` show manifests and NTP-filtered clock sync let every screen evaluate identical 60 fps shaders locally across AWS or offline LAN TLS.
- **Universal & Inclusive:** Operates smoothly indoors or outdoors—seated, standing, or accessible viewing zones—with configurable reduced-motion and low-power OLED standby safety safeguards.
