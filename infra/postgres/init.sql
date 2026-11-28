-- Runs once when the Postgres volume is created.
CREATE EXTENSION IF NOT EXISTS vector;
CREATE DATABASE hireloop_test OWNER hireloop;
\c hireloop_test
CREATE EXTENSION IF NOT EXISTS vector;
