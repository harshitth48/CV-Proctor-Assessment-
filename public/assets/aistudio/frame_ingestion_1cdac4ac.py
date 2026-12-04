import cv2
import time


camera = cv2.VideoCapture(0)

if not camera.isOpened():
    print("Could not open webcam.")
    exit()

frame_id = 0

while True:
    success, frame = camera.read()

    if not success:
        print("Could not read frame.")
        break

    frame_id += 1
    timestamp = time.time()

    print("Frame ID:", frame_id, "Timestamp:", timestamp)

    cv2.imshow("Webcam Frame", frame)

    
    if cv2.waitKey(1) & 0xFF == ord("q"):
        break

camera.release()
cv2.destroyAllWindows()